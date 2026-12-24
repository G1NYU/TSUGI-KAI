//! Reusable native runtime candidate extracted from the accepted Windows
//! research launcher and bounded asynchronous supervisor. Not yet connected
//! to activation or media grants. Only immutable reviewed bytes enter.
use std::{
    env,fs,io::{Read,Write},
    mem::{size_of,zeroed},
    os::windows::{ffi::OsStrExt,fs::MetadataExt,io::{AsRawHandle,FromRawHandle,OwnedHandle}},
    path::{Path,PathBuf},
    ptr::{null,null_mut},
    sync::mpsc,
    thread,
    time::{Duration,Instant},
};
use windows_sys::Win32::{
    Foundation::{GetLastError,LocalFree,ERROR_INSUFFICIENT_BUFFER,HANDLE,WAIT_OBJECT_0,WAIT_TIMEOUT},
    NetworkManagement::WindowsFirewall::NetworkIsolationGetAppContainerConfig,
    Security::{
        self,Authorization::{ConvertSidToStringSidW,ConvertStringSecurityDescriptorToSecurityDescriptorW},
        Isolation::{CreateAppContainerProfile,DeleteAppContainerProfile},
        SECURITY_ATTRIBUTES,SECURITY_CAPABILITIES,PSID,SID_AND_ATTRIBUTES,TOKEN_USER,TOKEN_APPCONTAINER_INFORMATION,
        TOKEN_QUERY,TokenUser,TokenIsAppContainer,TokenAppContainerSid,TokenCapabilities,
    },
    Storage::FileSystem::CreateDirectoryW,
    System::Memory::{GetProcessHeap,HeapFree},
    System::Threading::{
        self,CreateProcessW,GetCurrentProcess,OpenProcessToken,GetExitCodeProcess,ResumeThread,
        InitializeProcThreadAttributeList,UpdateProcThreadAttribute,DeleteProcThreadAttributeList,
        WaitForSingleObject,TerminateProcess,STARTUPINFOEXW,PROCESS_INFORMATION,
        CREATE_SUSPENDED,DETACHED_PROCESS,CREATE_UNICODE_ENVIRONMENT,EXTENDED_STARTUPINFO_PRESENT,
        PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES,PROC_THREAD_ATTRIBUTE_CHILD_PROCESS_POLICY,
        PROC_THREAD_ATTRIBUTE_HANDLE_LIST,STARTF_USESTDHANDLES,
    },
};
mod pipes;
use super::{nuvio_ipc::{self,Session,Step},nuvio_review::{Invocation,Permit,Revocation},nuvio_result::Reply};
use serde_json::json;
use sha2::{Digest,Sha256};

type Result<T>=std::result::Result<T,&'static str>;
const WALL:Duration=Duration::from_secs(12);
const MAX_IMAGE:usize=256*1024*1024;
const BOOTSTRAP:&str=include_str!("nuvio_runtime/bootstrap.js");
fn wide(value:&std::ffi::OsStr)->Vec<u16>{value.encode_wide().chain(Some(0)).collect()}
fn wtext(value:&str)->Vec<u16>{wide(std::ffi::OsStr::new(value))}
fn winerr(label:&'static str)->&'static str{
    // Fixed stage label and numeric Win32 status only. No paths or account SID.
    log::warn!("Nuvio runtime {label}: Win32 {}",unsafe{GetLastError()});
    label
}
fn token(process:HANDLE)->Result<OwnedHandle>{
    let mut raw=null_mut();
    if unsafe{OpenProcessToken(process,TOKEN_QUERY,&mut raw)}==0||raw.is_null(){return Err(winerr("sandbox-token"));}
    Ok(unsafe{OwnedHandle::from_raw_handle(raw)})
}
/// Owned, pointer-aligned storage for the API's self-relative token results.
fn token_info(token:&OwnedHandle,class:Security::TOKEN_INFORMATION_CLASS)->Result<(Vec<usize>,usize)>{
    let mut needed=0;
    let first=unsafe{Security::GetTokenInformation(token.as_raw_handle(),class,null_mut(),0,&mut needed)};
    if first!=0||unsafe{GetLastError()}!=ERROR_INSUFFICIENT_BUFFER||needed==0||needed>65536{
        return Err(winerr("sandbox-token-size"));
    }
    let mut buffer=vec![0usize;(needed as usize).div_ceil(size_of::<usize>())];
    let mut actual=0;
    if unsafe{Security::GetTokenInformation(token.as_raw_handle(),class,buffer.as_mut_ptr().cast(),needed,&mut actual)}==0
        ||actual==0||actual>needed{return Err(winerr("sandbox-token-information"));}
    Ok((buffer,actual as usize))
}
fn sid_text(sid:PSID)->Result<String>{
    if sid.is_null(){return Err("sandbox-null-sid");}
    let mut raw=null_mut();
    if unsafe{ConvertSidToStringSidW(sid,&mut raw)}==0||raw.is_null(){return Err(winerr("sandbox-sid"));}
    let mut length=0usize;
    while length<256&&unsafe{*raw.add(length)}!=0{length+=1;}
    let result=if length==256{Err("sandbox-sid-length")}else{
        String::from_utf16(unsafe{std::slice::from_raw_parts(raw,length)}).map_err(|_|"sandbox-sid-text")
    };
    unsafe{LocalFree(raw.cast());}
    result.and_then(|sid|{
        if !sid.starts_with("S-1-")||!sid.bytes().all(|b|b.is_ascii_digit()||b==b'S'||b==b'-'){Err("sandbox-sid-text")}else{Ok(sid)}
    })
}
fn current_user()->Result<String>{
    let token=token(unsafe{GetCurrentProcess()})?;
    let (bytes,len)=token_info(&token,TokenUser)?;
    if len<size_of::<TOKEN_USER>(){return Err("sandbox-user");}
    sid_text(unsafe{(*bytes.as_ptr().cast::<TOKEN_USER>()).User.Sid})
}
fn verify_container(process:HANDLE,expected:&str)->Result<()>{
    let token=token(process)?;
    let (flag,len)=token_info(&token,TokenIsAppContainer)?;
    if len!=4||unsafe{*flag.as_ptr().cast::<u32>()}==0{return Err("sandbox-token-not-container");}
    let (caps,len)=token_info(&token,TokenCapabilities)?;
    if len<4||unsafe{*caps.as_ptr().cast::<u32>()}!=0{return Err("sandbox-token-capabilities");}
    let (sid,len)=token_info(&token,TokenAppContainerSid)?;
    if len<size_of::<TOKEN_APPCONTAINER_INFORMATION>()||
        sid_text(unsafe{(*sid.as_ptr().cast::<TOKEN_APPCONTAINER_INFORMATION>()).TokenAppContainer})?!=expected{
        return Err("sandbox-token-sid");
    }
    Ok(())
}

// Windows owns the returned array and each SID allocation. The documented
// API contract frees each SID and then the array with the process heap.
// This is read-only; never add an exemption or enumerate SIDs into logs.
struct LoopbackList { entries:*mut SID_AND_ATTRIBUTES,count:u32 }
impl Drop for LoopbackList {
    fn drop(&mut self){
        if self.entries.is_null(){return;}
        let heap=unsafe{GetProcessHeap()};
        if heap.is_null(){return;}
        for index in 0..self.count as usize{
            let sid=unsafe{(*self.entries.add(index)).Sid};
            if !sid.is_null(){unsafe{HeapFree(heap,0,sid.cast());}}
        }
        unsafe{HeapFree(heap,0,self.entries.cast());}
    }
}
fn verify_no_loopback_exemption(expected:PSID)->Result<()>{
    if expected.is_null()||unsafe{Security::IsValidSid(expected)}==0{return Err("sandbox-loopback-sid");}
    let mut list=LoopbackList{entries:null_mut(),count:0};
    let status=unsafe{NetworkIsolationGetAppContainerConfig(&mut list.count,&mut list.entries)};
    if status!=0{
        eprintln!("AppContainer read-only loopback policy status {status}");
        return Err("sandbox-loopback-policy");
    }
    if list.entries.is_null()&&list.count!=0{return Err("sandbox-loopback-policy-list");}
    for index in 0..list.count as usize{
        let sid=unsafe{(*list.entries.add(index)).Sid};
        if sid.is_null()||unsafe{Security::IsValidSid(sid)}==0{return Err("sandbox-loopback-policy-sid");}
        if unsafe{Security::EqualSid(expected,sid)}!=0{return Err("sandbox-loopback-exemption-present");}
    }
    Ok(())
}

struct Profile { name:Vec<u16>,sid:PSID,created:bool }
impl Profile {
    fn new(name:&str)->Result<Self>{
        let name=wtext(name);
        let description=wtext("TSUGI restricted Nuvio worker");
        let mut sid=null_mut();
        let status=unsafe{CreateAppContainerProfile(name.as_ptr(),name.as_ptr(),description.as_ptr(),null(),0,&mut sid)};
        // Never adopt an existing profile, change a network exemption or
        // delete someone else's app-container state.
        if status!=0||sid.is_null(){
            if status==0{unsafe{DeleteAppContainerProfile(name.as_ptr());}}
            if !sid.is_null(){unsafe{Security::FreeSid(sid);}}
            eprintln!("AppContainer fixture profile HRESULT {status:#x}");
            return Err("sandbox-profile");
        }
        Ok(Self{name,sid,created:true})
    }
    fn cleanup(&mut self)->Result<()>{
        if self.created{
            if unsafe{DeleteAppContainerProfile(self.name.as_ptr())}!=0{return Err("sandbox-profile-cleanup");}
            self.created=false;
        }
        Ok(())
    }
}
impl Drop for Profile{
    fn drop(&mut self){
        let _=self.cleanup();
        unsafe{Security::FreeSid(self.sid);}
    }
}
fn private_dir(path:&Path,user:&str,app:Option<&str>)->Result<()>{
    directory_with_access(path,user,app,false)
}
fn directory_with_access(path:&Path,user:&str,app:Option<&str>,cache:bool)->Result<()>{
    let mut descriptor=format!("O:{user}D:P(A;OICI;FA;;;{user})");
    if let Some(sid)=app{
        // Only the disposable Deno cache needs Modify. The executable and
        // original inputs retain RX; the private sentinel retains owner-only.
        let rights=if cache{"0x1301bf"}else{"GRGX"};
        descriptor.push_str(&format!("(A;OICI;{rights};;;{sid})"));
    }
    let mut sd=null_mut();
    if unsafe{ConvertStringSecurityDescriptorToSecurityDescriptorW(wtext(&descriptor).as_ptr(),1,&mut sd,null_mut())}==0||sd.is_null(){
        return Err(winerr("sandbox-descriptor"));
    }
    let attributes=SECURITY_ATTRIBUTES{nLength:size_of::<SECURITY_ATTRIBUTES>() as u32,lpSecurityDescriptor:sd,bInheritHandle:0};
    let ok=unsafe{CreateDirectoryW(wide(path.as_os_str()).as_ptr(),&attributes)};
    unsafe{LocalFree(sd.cast());}
    if ok==0{return Err(winerr("sandbox-directory"));}
    Ok(())
}

struct Attributes { storage:Vec<usize> }
impl Attributes {
    fn new(count:u32)->Result<Self>{
        let mut len=0usize;
        let first=unsafe{InitializeProcThreadAttributeList(null_mut(),count,0,&mut len)};
        if first!=0||unsafe{GetLastError()}!=ERROR_INSUFFICIENT_BUFFER||len==0||len>65536{return Err(winerr("sandbox-attribute-size"));}
        let mut storage=vec![0usize;len.div_ceil(size_of::<usize>())];
        if unsafe{InitializeProcThreadAttributeList(storage.as_mut_ptr().cast(),count,0,&mut len)}==0{return Err(winerr("sandbox-attribute-list"));}
        Ok(Self{storage})
    }
    fn raw(&mut self)->Threading::LPPROC_THREAD_ATTRIBUTE_LIST{self.storage.as_mut_ptr().cast()}
    fn set<T>(&mut self,attribute:u32,value:&T)->Result<()>{
        if unsafe{UpdateProcThreadAttribute(self.raw(),0,attribute as usize,(value as *const T).cast(),size_of::<T>(),null_mut(),null())}==0{
            return Err(winerr("sandbox-attribute-value"));
        }
        Ok(())
    }
}
impl Drop for Attributes{fn drop(&mut self){unsafe{DeleteProcThreadAttributeList(self.raw());}}}
struct Process { process:OwnedHandle,thread:OwnedHandle,finished:bool }
impl Process{
    fn try_success(&mut self)->Result<Option<bool>>{
        match unsafe{WaitForSingleObject(self.process.as_raw_handle(),0)}{
            WAIT_OBJECT_0=>{
                let mut code=0;
                if unsafe{GetExitCodeProcess(self.process.as_raw_handle(),&mut code)}==0{return Err(winerr("sandbox-ipc-exit"));}
                self.finished=true;
                Ok(Some(code==0))
            },
            WAIT_TIMEOUT=>Ok(None),
            _=>Err(winerr("sandbox-ipc-wait")),
        }
    }
    fn terminate_reap(&mut self)->Result<()>{
        if !self.finished{
            // Job close normally terminates it; explicit termination also
            // handles an already signaled child without trusting its output.
            unsafe{TerminateProcess(self.process.as_raw_handle(),1);}
            if unsafe{WaitForSingleObject(self.process.as_raw_handle(),5000)}!=WAIT_OBJECT_0{
                return Err("sandbox-ipc-reap");
            }
            self.finished=true;
        }
        Ok(())
    }
}
impl Drop for Process{
    fn drop(&mut self){
        if !self.finished{
            unsafe{TerminateProcess(self.process.as_raw_handle(),1);WaitForSingleObject(self.process.as_raw_handle(),5000);}
        }
    }
}
fn quoted(args:&[&std::ffi::OsStr])->Result<Vec<u16>>{
    let mut command=Vec::new();
    for (i,arg) in args.iter().enumerate(){
        let chars:Vec<u16>=arg.encode_wide().collect();
        // Inputs are fixed filenames, SID, mode and port; no trailing slash,
        // quotes or embedded NUL. No shell is involved.
        if chars.is_empty()||chars.contains(&0)||chars.contains(&34)||chars.last()==Some(&92){return Err("sandbox-argument");}
        if i!=0{command.push(32);}
        command.push(34);command.extend(chars);command.push(34);
    }
    command.push(0);
    Ok(command)
}
fn launch_command(exe:&Path,dir:&Path,args:&[&std::ffi::OsStr],profile:&Profile,cache:&Path,handles:&[HANDLE;3])->Result<Process>{
    let mut command=quoted(args)?;
    let caps=SECURITY_CAPABILITIES{AppContainerSid:profile.sid,Capabilities:null_mut(),CapabilityCount:0,Reserved:0};
    let child_policy=1u32; // PROCESS_CREATION_CHILD_PROCESS_RESTRICTED
    let mut attrs=Attributes::new(3)?;
    attrs.set(PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES,&caps)?;
    attrs.set(PROC_THREAD_ATTRIBUTE_CHILD_PROCESS_POLICY,&child_policy)?;
    pipes::verify_child_handles(handles)?;
    attrs.set(PROC_THREAD_ATTRIBUTE_HANDLE_LIST,handles)?;
    let mut startup:STARTUPINFOEXW=unsafe{zeroed()};
    startup.StartupInfo.cb=size_of::<STARTUPINFOEXW>() as u32;
    startup.StartupInfo.dwFlags|=STARTF_USESTDHANDLES;
    startup.StartupInfo.hStdInput=handles[0];
    startup.StartupInfo.hStdOutput=handles[1];
    startup.StartupInfo.hStdError=handles[2];
    startup.lpAttributeList=attrs.raw();
    let mut info:PROCESS_INFORMATION=unsafe{zeroed()};
    // AppContainer setup resolves LOCALAPPDATA\\Packages during CreateProcessW.
    // Keep the block minimal: never inherit the caller's environment or secrets.
    // Windows reroutes LOCALAPPDATA/TEMP/TMP to the new container profile.
    let local=env::var_os("LOCALAPPDATA").filter(|v|!v.is_empty()).ok_or("sandbox-localappdata")?;
    let system=env::var_os("SystemRoot").filter(|v|!v.is_empty()).ok_or("sandbox-system-root")?;
    let mut environment=Vec::<u16>::new();
    let mut variables=Vec::new();
    variables.push(("DENO_DIR",cache.as_os_str().to_owned(),true));
    variables.push(("DENO_NO_UPDATE_CHECK",std::ffi::OsString::from("1"),false));
    variables.push(("LOCALAPPDATA",local,true));
    variables.push(("SystemRoot",system,true));
    variables.push(("TEMP",cache.as_os_str().to_owned(),true));
    variables.push(("TMP",cache.as_os_str().to_owned(),true));
    // Fixed names in case-insensitive ordinal order.
    for (name,value,is_path) in variables {
        if (is_path&&!Path::new(&value).is_absolute())||value.encode_wide().any(|c|c==0){return Err("sandbox-environment-path");}
        environment.extend(name.encode_utf16());
        environment.push(61);
        environment.extend(value.encode_wide());
        environment.push(0);
    }
    environment.push(0);
    // Exactly three explicit pipe handles; never ambient handles or env.
    // The child is suspended until its token and Job Object are checked.
    let ok=unsafe{CreateProcessW(wide(exe.as_os_str()).as_ptr(),command.as_mut_ptr(),null(),null(),1,
        CREATE_SUSPENDED|DETACHED_PROCESS|CREATE_UNICODE_ENVIRONMENT|EXTENDED_STARTUPINFO_PRESENT,
        environment.as_ptr().cast(),wide(dir.as_os_str()).as_ptr(),&startup.StartupInfo,&mut info)};
    if ok==0{return Err(winerr("sandbox-create-process"));}
    let process=unsafe{OwnedHandle::from_raw_handle(info.hProcess)};
    let thread=unsafe{OwnedHandle::from_raw_handle(info.hThread)};
    Ok(Process{process,thread,finished:false})
}
#[repr(C)]
#[derive(Default)]
struct BasicLimits {
    process_time: i64,
    job_time: i64,
    flags: u32,
    working_min: usize,
    working_max: usize,
    active_processes: u32,
    affinity: usize,
    priority: u32,
    scheduling: u32,
}

#[repr(C)]
#[derive(Default)]
struct ExtendedLimits {
    basic: BasicLimits,
    io: [u64; 6],
    process_memory: usize,
    job_memory: usize,
    peak_process: usize,
    peak_job: usize,
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn CreateJobObjectW(attributes: *const std::ffi::c_void, name: *const u16) -> *mut std::ffi::c_void;
    fn SetInformationJobObject(job: *mut std::ffi::c_void, class: i32, info: *const std::ffi::c_void, len: u32) -> i32;
    fn AssignProcessToJobObject(job: *mut std::ffi::c_void, process: *mut std::ffi::c_void) -> i32;
}

pub(super) struct Job(OwnedHandle);
impl Job {
    pub(super) fn new() -> Result<Self> {
        const PROCESS_TIME: u32 = 0x2;
        const ACTIVE_PROCESS: u32 = 0x8;
        const PROCESS_MEMORY: u32 = 0x100;
        const KILL_ON_CLOSE: u32 = 0x2000;
        // Unnamed, non-inheritable job. No breakaway flags.
        let raw = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if raw.is_null() { return Err("create-job"); }
        let job = Self(unsafe { OwnedHandle::from_raw_handle(raw) });
        let mut limits = ExtendedLimits::default();
        limits.basic.flags = PROCESS_TIME | ACTIVE_PROCESS | PROCESS_MEMORY | KILL_ON_CLOSE;
        limits.basic.active_processes = 1;
        limits.basic.process_time = 30_000_000; // three seconds, in 100 ns units
        limits.process_memory = 768 * 1024 * 1024;
        let ok = unsafe {
            SetInformationJobObject(job.0.as_raw_handle(), 9,
                (&limits as *const ExtendedLimits).cast(),
                std::mem::size_of::<ExtendedLimits>() as u32)
        };
        if ok == 0 { return Err("configure-job"); }
        Ok(job)
    }
    pub(super) fn attach_handle(&self, handle:std::os::windows::io::RawHandle) -> Result<()> {
        if unsafe { AssignProcessToJobObject(self.0.as_raw_handle(), handle) } == 0 {
            return Err("attach-job");
        }
        Ok(())
    }
}


struct Root(PathBuf);
impl Root {
    fn new(profile:&Profile)->Result<Self>{
        let parent=env::temp_dir();
        let meta=fs::symlink_metadata(&parent).map_err(|_|"sandbox-temp")?;
        if !parent.is_absolute()||!meta.is_dir()||meta.file_attributes()&0x400!=0{return Err("sandbox-temp");}
        let mut nonce=[0u8;16];getrandom::fill(&mut nonce).map_err(|_|"sandbox-nonce")?;
        let name:String=nonce.iter().map(|b|format!("{b:02x}")).collect();
        let path=parent.join(format!("tsugi-nuvio-worker-{name}"));
        private_dir(&path,&current_user()?,Some(&sid_text(profile.sid)?))?;
        Ok(Self(path))
    }
    fn cleanup(&self)->Result<()>{
        match fs::symlink_metadata(&self.0){
            Ok(meta) if meta.is_dir()&&meta.file_attributes()&0x400==0=>{
                // Rust's Windows remove_dir_all does not follow directory
                // symlinks/junctions. Only our unique RX root is removed.
                fs::remove_dir_all(&self.0).map_err(|_|"sandbox-root-cleanup")
            },
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(()),
            _=>Err("sandbox-root-cleanup"),
        }
    }
}
impl Drop for Root{fn drop(&mut self){let _=self.cleanup();}}

/// Native-only verified bytes. No renderer path, expected digest, runtime
/// version probe, or arbitrary executable can construct this value.
/// The first application gate uses the existing pinned upstream archive.
/// A fixed packaged-executable digest and activation wiring are still required.
pub(super) struct RuntimeImage{bytes:Vec<u8>}
impl RuntimeImage{
    #[cfg(test)]
    fn from_pinned_archive(path:&Path)->Result<Self>{
        const ARCHIVE_SHA:&str="cba84b26e0df5ae7f74fc66b86a95b866872a86292ebd84fa1e959927edd93bf";
        let file=fs::File::open(path).map_err(|_|"nuvio-runtime-archive")?;
        let mut archive=Vec::new();
        file.take(MAX_IMAGE as u64+1).read_to_end(&mut archive).map_err(|_|"nuvio-runtime-archive")?;
        if archive.is_empty()||archive.len()>MAX_IMAGE||format!("{:x}",Sha256::digest(&archive))!=ARCHIVE_SHA{
            return Err("nuvio-runtime-archive-digest");
        }
        let mut zip=zip::ZipArchive::new(std::io::Cursor::new(archive)).map_err(|_|"nuvio-runtime-archive")?;
        let entry=zip.by_name("deno.exe").map_err(|_|"nuvio-runtime-executable")?;
        if !entry.is_file()||entry.size()==0||entry.size()>MAX_IMAGE as u64{return Err("nuvio-runtime-executable");}
        let expected=entry.size() as usize;
        let mut bytes=Vec::new();
        entry.take(MAX_IMAGE as u64+1).read_to_end(&mut bytes).map_err(|_|"nuvio-runtime-executable")?;
        if bytes.len()!=expected||!bytes.starts_with(b"MZ"){return Err("nuvio-runtime-executable");}
        // Hash of public, archive-verified executable for future package pin.
        println!("Pinned Deno 2.9.8 executable SHA256 {:x}",Sha256::digest(&bytes));
        Ok(Self{bytes})
    }
    fn stage(&self,destination:&Path)->Result<()>{
        if self.bytes.is_empty()||self.bytes.len()>MAX_IMAGE{return Err("nuvio-runtime-executable");}
        let mut file=fs::OpenOptions::new().write(true).create_new(true).open(destination).map_err(|_|"sandbox-stage")?;
        file.write_all(&self.bytes).and_then(|_|file.sync_all()).map_err(|_|"sandbox-stage")?;
        drop(file);
        let mut actual=Vec::new();
        fs::File::open(destination).map_err(|_|"sandbox-stage")?.take(MAX_IMAGE as u64+1)
            .read_to_end(&mut actual).map_err(|_|"sandbox-stage")?;
        if actual.len()!=self.bytes.len()||Sha256::digest(&actual)!=Sha256::digest(&self.bytes){return Err("sandbox-stage-integrity");}
        Ok(())
    }
}

enum BrokerStep{Reply(Vec<u8>),Final(Reply)}

// Shared production-shaped supervisor: only a consumed native review permit
// enters the broker task. There is no synthetic response or test-mode branch.
// Kill/reap before waiting for a blocked broker; the caller must keep its
// execution slot occupied until this function returns.
fn supervise(mut child:Process,job:Job,mut input:fs::File,mut output:fs::File,
    identity:Invocation,mut permit:Permit,revoke:Revocation,start:Vec<u8>)->Result<Reply>{
    let (outgoing,to_child)=mpsc::sync_channel::<Vec<u8>>(1);
    let (from_child,incoming)=mpsc::sync_channel(1);
    let (to_broker,commands)=mpsc::sync_channel::<Vec<u8>>(1);
    let (from_broker,responses)=mpsc::sync_channel::<Result<BrokerStep>>(1);
    let writer=thread::Builder::new().spawn(move||->Result<()>{
        for frame in to_child{nuvio_ipc::write_frame(&mut input,&frame)?;}
        Ok(())
    }).map_err(|_|"ipc-thread")?;
    let reader=thread::Builder::new().spawn(move||{
        loop{
            let frame=nuvio_ipc::read_frame(&mut output);
            let end=!matches!(&frame,Ok(Some(_)));
            if from_child.send(frame).is_err()||end{break;}
        }
    }).map_err(|_|"ipc-thread")?;
    let broker=thread::Builder::new().spawn(move||{
        let mut session=Session::new();
        for frame in commands{
            match session.handle(&frame,|url|permit.get(&identity,url)){
                Ok(Step::Reply(reply))=>{
                    if from_broker.send(Ok(BrokerStep::Reply(reply))).is_err(){return;}
                },
                Ok(Step::Result(payload))=>{
                    let _=from_broker.send(permit.admit(&identity,&payload).map(BrokerStep::Final));
                    return;
                },
                Err(error)=>{let _=from_broker.send(Err(error));return;},
            }
        }
    }).map_err(|_|"ipc-thread")?;
    let mut final_reply=None;
    let mut eof=false;
    let mut busy=false;
    let deadline=Instant::now()+WALL;
    let result=if revoke.is_revoked(){Err("review-revoked")}
        else if outgoing.try_send(start).is_err(){Err("ipc-start")}
        else{loop{
        if revoke.is_revoked(){break Err("review-revoked");}
        if Instant::now()>=deadline{break Err("ipc-timeout");}
        if busy{
            match responses.try_recv(){
                Ok(Ok(BrokerStep::Reply(reply)))=>{
                    busy=false;
                    if outgoing.try_send(reply).is_err(){break Err("ipc-reply");}
                },
                Ok(Ok(BrokerStep::Final(reply)))=>{busy=false;final_reply=Some(reply);},
                Ok(Err(error))=>break Err(error),
                Err(mpsc::TryRecvError::Disconnected)=>break Err("ipc-broker-task"),
                Err(mpsc::TryRecvError::Empty)=>(),
            }
        }
        match incoming.recv_timeout(Duration::from_millis(20)){
            Ok(Ok(Some(frame)))=>{
                if busy||final_reply.is_some(){break Err("ipc-message");}
                if to_broker.try_send(frame).is_err(){break Err("ipc-broker-task");}
                busy=true;
            },
            Ok(Ok(None))=>eof=true,
            Ok(Err(error))=>break Err(error),
            Err(mpsc::RecvTimeoutError::Timeout)=>(),
            Err(mpsc::RecvTimeoutError::Disconnected) if eof=>thread::sleep(Duration::from_millis(20)),
            Err(mpsc::RecvTimeoutError::Disconnected)=>break Err("ipc-reader"),
        }
        if eof&&!busy{
            match child.try_success(){
                Ok(Some(true))=>break final_reply.take().ok_or("ipc-result"),
                Ok(Some(false))=>break Err("ipc-exit"),
                Ok(None)=>(),
                Err(error)=>break Err(error),
            }
        }
    }};
    if result.is_err(){revoke.revoke();}
    drop(incoming);drop(outgoing);drop(to_broker);drop(job);
    let reaped=child.terminate_reap();
    drop(responses);
    let written=writer.join().map_err(|_|"ipc-writer");
    let read=reader.join().map_err(|_|"ipc-reader");
    let brokered=broker.join().map_err(|_|"ipc-broker-task");
    reaped?;read?;brokered?;
    let reply=result?;
    written??;
    if revoke.is_revoked(){return Err("review-revoked");}
    Ok(reply)
}

/// Executes an exact native permit inside a fresh confined worker. Does not
/// accept raw source or a caller-provided executable path, persist activation,
/// issue a media grant, or expose any native stream URL to the renderer.
pub(super) fn run(image:&RuntimeImage,identity:Invocation,permit:Permit)->Result<Reply>{
    let revoke=permit.revocation();
    let target=permit.target(&identity)?;
    let start=serde_json::to_vec(&json!({"version":1,"kind":"start","code":permit.source(&identity)?,
        "tmdbId":target.tmdb_id(),"mediaType":target.media_type(),"season":target.season(),"episode":target.episode()}))
        .map_err(|_|"ipc-start")?;
    if start.is_empty()||start.len()>nuvio_ipc::MAX_FRAME{return Err("ipc-start");}
    let mut nonce=[0u8;16];getrandom::fill(&mut nonce).map_err(|_|"sandbox-nonce")?;
    let name:String=nonce.iter().map(|b|format!("{b:02x}")).collect();
    let mut profile=Profile::new(&format!("Tsugi.Nuvio.Worker.{name}"))?;
    verify_no_loopback_exemption(profile.sid)?;
    let sid=sid_text(profile.sid)?;
    let root=Root::new(&profile)?;
    let exe=root.0.join("deno.exe");
    image.stage(&exe)?;
    let cache=root.0.join("cache");
    directory_with_access(&cache,&current_user()?,Some(&sid),true)?;
    let bootstrap=root.0.join("worker.js");
    fs::OpenOptions::new().write(true).create_new(true).open(&bootstrap)
        .and_then(|mut file|file.write_all(BOOTSTRAP.as_bytes())).map_err(|_|"sandbox-bootstrap")?;
    permit.target(&identity)?;
    let mut args=vec![exe.as_os_str().to_owned()];
    args.extend(["run","--no-config","--no-lock","--no-npm","--no-remote","--cached-only",
        "--no-prompt","--deny-read","--deny-write","--deny-net","--deny-env",
        "--deny-run","--deny-ffi","--deny-sys","--deny-import","--no-code-cache","--ext=js"]
        .into_iter().map(std::ffi::OsString::from));
    args.push(bootstrap.as_os_str().to_owned());
    let args:Vec<_>=args.iter().map(|arg|arg.as_os_str()).collect();
    let pipes=pipes::Pipes::new()?;
    let handles=pipes.child_handles();
    let job=Job::new()?;
    let child=launch_command(&exe,&root.0,&args,&profile,&cache,&handles)?;
    verify_container(child.process.as_raw_handle(),&sid)?;
    pipes::attest_handles(child.process.as_raw_handle(),&handles,None)?;
    let (input,output,stderr)=pipes.into_parent();
    job.attach_handle(child.process.as_raw_handle())?;
    permit.target(&identity)?;
    if unsafe{ResumeThread(child.thread.as_raw_handle())}!=1{return Err(winerr("sandbox-resume"));}
    let errors=thread::Builder::new().spawn(move||pipes::collect(stderr)).map_err(|_|"ipc-thread")?;
    let result=supervise(child,job,input,output,identity,permit,revoke.clone(),start);
    // Never log child stderr; a real plugin could include private content.
    let stderr=errors.join().map_err(|_|"ipc-stderr")?;
    verify_no_loopback_exemption(profile.sid)?;
    root.cleanup()?;
    profile.cleanup()?;
    let reply=result?;
    stderr?;
    if revoke.is_revoked(){return Err("review-revoked");}
    Ok(reply)
}

#[cfg(test)]
mod tests{
    use super::*;
    use super::super::{nuvio_install::fixture_prepared,nuvio_review::Target};
    use std::sync::atomic::AtomicBool;

    fn invoke(image:&RuntimeImage,code:&str,origins:&[&str],target:Target)->Result<Reply>{
        let cancel=AtomicBool::new(false);
        let prepared=fixture_prepared(1,"1",code);
        let digest=prepared.summary()["sha256"].as_str().unwrap().to_owned();
        let approved=prepared.approve(1,&digest,origins,&cancel)?;
        let (identity,permit,_)=approved.invocation(1,target,&cancel)?;
        run(image,identity,permit)
    }

    #[test]
    #[ignore="requires exact upstream pinned Deno archive and Windows AppContainer"]
    fn native_runtime_acceptance(){
        let path=PathBuf::from(env::var_os("TSUGI_NUVIO_ARCHIVE").expect("pinned archive path"));
        let image=RuntimeImage::from_pinned_archive(&path).unwrap();
        let movie=Target::new("603","movie",None,None).unwrap();
        let live=r#"module.exports.getStreams=async(id,kind,season,episode)=>{
          if(id!=="603"||kind!=="movie"||season!==undefined||episode!==undefined)throw Error("args");
          const response=await fetch("https://example.com/");
          if(!response.ok||!(await response.text()).includes("Example Domain"))throw Error("body");
          for(const [url,options] of [
            ["https://example.org/",undefined],["https://127.0.0.1/",undefined],
            ["https://example.com/",{method:"POST"}],["https://example.com/",{headers:{"X-Test":"fixture"}}]
          ]){
            let refused=false;try{await fetch(url,options);}catch{refused=true;}
            if(!refused)throw Error("unexpected request");
          }
          return [{title:"Reviewed public GET",url:"https://media.example.invalid/fixture.mp4"}];
        };"#;
        let reply=invoke(&image,live,&["https://example.com"],movie).unwrap();
        assert_eq!(reply.rejected(),0);
        assert_eq!(reply.streams().len(),1);
        assert_eq!(reply.streams()[0].url(),"https://media.example.invalid/fixture.mp4");
        println!("PASS exact native reviewed revision, restricted standard GET and admitted result");
        let tv=Target::new("42","tv",Some(0),Some(7)).unwrap();
        let offline=r#"globalThis.getStreams=async(id,kind,s,e)=>{
          if(id!=="42"||kind!=="tv"||s!==0||e!==7)throw Error("args");
          for(const name of ["read","write","net","env","run","ffi","sys","import"]){
            if((await Deno.permissions.query({name})).state!=="denied")throw Error("permission");
          }
          for(const operation of [
            ()=>Deno.readTextFile("worker.js"),
            ()=>Deno.writeTextFile("worker.js","unexpected"),
            ()=>Deno.connect({hostname:"127.0.0.1",port:9}),
            ()=>new Deno.Command(Deno.execPath(),{args:["--version"]}).output(),
            ()=>fetch("https://example.com/")
          ]){
            let refused=false;try{await operation();}catch{refused=true;}
            if(!refused)throw Error("unexpected permission");
          }
          return [{title:"Offline exact episode",url:"https://media.example.invalid/s0e7.mp4"}];
        };"#;
        let reply=invoke(&image,offline,&[],tv).unwrap();
        assert_eq!(reply.streams()[0].url(),"https://media.example.invalid/s0e7.mp4");
        println!("PASS offline reviewed TV target and direct-operation refusals");
        let oversized=r#"module.exports.getStreams=()=>{
          const header=new Uint8Array(4);new DataView(header.buffer).setUint32(0,512*1024+1);
          Deno.stdout.writeSync(header);return [];
        };"#;
        assert!(invoke(&image,oversized,&[],movie).is_err());
        let reply=invoke(&image,offline,&[],tv).unwrap();
        assert_eq!(reply.rejected(),0);
        println!("PASS application-core oversized-frame refusal and fresh confined recovery");
    }
}
