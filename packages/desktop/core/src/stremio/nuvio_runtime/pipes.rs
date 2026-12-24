//! Exact inherited standard pipe objects; parent ends are noninheritable.
use super::*;
use std::io::Read;
use windows_sys::Win32::{
    Foundation::{GetHandleInformation,SetHandleInformation,HANDLE_FLAG_INHERIT,ERROR_INVALID_HANDLE,
        DuplicateHandle,CompareObjectHandles,DUPLICATE_SAME_ACCESS},
    System::Pipes::CreatePipe,
};

const LIMIT:usize=8192;
fn pipe_pair()->Result<(OwnedHandle,OwnedHandle)>{
    let attributes=SECURITY_ATTRIBUTES{nLength:size_of::<SECURITY_ATTRIBUTES>() as u32,
        lpSecurityDescriptor:null_mut(),bInheritHandle:1};
    let mut r=null_mut();let mut w=null_mut();
    if unsafe{CreatePipe(&mut r,&mut w,&attributes,4096)}==0{return Err(winerr("sandbox-pipe-create"));}
    let read=unsafe{OwnedHandle::from_raw_handle(r)};
    let write=unsafe{OwnedHandle::from_raw_handle(w)};
    Ok((read,write))
}
fn inheritable(handle:HANDLE)->Result<bool>{
    if handle.is_null(){return Err("sandbox-pipe-null");}
    let mut flags=0u32;
    if unsafe{GetHandleInformation(handle,&mut flags)}==0{return Err(winerr("sandbox-pipe-flags"));}
    Ok(flags&HANDLE_FLAG_INHERIT!=0)
}
fn parent_only(handle:&OwnedHandle)->Result<()>{
    let raw=handle.as_raw_handle();
    if unsafe{SetHandleInformation(raw,HANDLE_FLAG_INHERIT,0)}==0{return Err(winerr("sandbox-pipe-parent"));}
    if inheritable(raw)?{return Err("sandbox-pipe-parent-inheritable");}
    Ok(())
}
pub(super) fn verify_child_handles(handles:&[HANDLE;3])->Result<()>{
    if handles[0]==handles[1]||handles[0]==handles[2]||handles[1]==handles[2]{
        return Err("sandbox-pipe-duplicate");
    }
    for &handle in handles{
        if !inheritable(handle)?{return Err("sandbox-pipe-child-not-inheritable");}
    }
    Ok(())
}

pub(super) struct Pipes{
    child_in:OwnedHandle,child_out:OwnedHandle,child_err:OwnedHandle,
    parent_in:OwnedHandle,parent_out:OwnedHandle,parent_err:OwnedHandle,
}
impl Pipes{
    pub(super) fn new()->Result<Self>{
        let (child_in,parent_in)=pipe_pair()?;
        let (parent_out,child_out)=pipe_pair()?;
        let (parent_err,child_err)=pipe_pair()?;
        for handle in [&parent_in,&parent_out,&parent_err]{parent_only(handle)?;}
        Ok(Self{child_in,child_out,child_err,parent_in,parent_out,parent_err})
    }
    pub(super) fn child_handles(&self)->[HANDLE;3]{
        [self.child_in.as_raw_handle(),self.child_out.as_raw_handle(),self.child_err.as_raw_handle()]
    }
    pub(super) fn into_parent(self)->(fs::File,fs::File,fs::File){
        let Self{child_in,child_out,child_err,parent_in,parent_out,parent_err}=self;
        // No child-end duplicates survive in the parent after launch.
        drop(child_in);drop(child_out);drop(child_err);
        (fs::File::from(parent_in),fs::File::from(parent_out),fs::File::from(parent_err))
    }
}

// The trusted parent checks the suspended process's actual handle table.
// Never make the confined child reference a deliberately invalid handle:
// strict handle mitigation can terminate it with STATUS_INVALID_HANDLE.
fn duplicate_from(process:HANDLE,raw:HANDLE)->Result<Option<OwnedHandle>>{
    let mut copy=null_mut();
    let ok=unsafe{DuplicateHandle(process,raw,GetCurrentProcess(),&mut copy,0,0,DUPLICATE_SAME_ACCESS)};
    if ok==0{
        let error=unsafe{GetLastError()};
        if error==ERROR_INVALID_HANDLE{return Ok(None);}
        eprintln!("AppContainer pipe handle inspection Win32 {error}");
        return Err("sandbox-pipe-inspect");
    }
    if copy.is_null(){return Err("sandbox-pipe-inspect-null");}
    Ok(Some(unsafe{OwnedHandle::from_raw_handle(copy)}))
}
pub(super) fn attest_handles(process:HANDLE,handles:&[HANDLE;3],omitted:Option<HANDLE>)->Result<()>{
    let mut flags=0u32;
    let ok=unsafe{Threading::GetProcessMitigationPolicy(process,Threading::ProcessStrictHandleCheckPolicy,
        (&mut flags as *mut u32).cast(),size_of::<u32>())};
    if ok==0||flags&1==0{return Err("sandbox-strict-handle-policy");}
    // Positive controls: each exact listed value must identify the same
    // kernel object, not merely some handle allocated at that number.
    for &raw in handles{
        let copy=duplicate_from(process,raw)?.ok_or("sandbox-pipe-missing-inherited")?;
        if unsafe{CompareObjectHandles(raw,copy.as_raw_handle())}==0{
            return Err("sandbox-pipe-inherited-object");
        }
    }
    if let Some(raw)=omitted{
        if let Some(copy)=duplicate_from(process,raw)?{
            if unsafe{CompareObjectHandles(raw,copy.as_raw_handle())}!=0{
                return Err("sandbox-pipe-ambient-inherited");
            }
            // Inheritance preserves the handle value; a different object
            // at that value is not an inherited reference to the sentinel.
            println!("Omitted handle value refers to a different kernel object");
        }else{
            println!("Omitted inheritable handle absent from suspended child");
        }
    }
    Ok(())
}

pub(super) fn collect(input:fs::File)->Result<Vec<u8>>{
    let mut bytes=Vec::new();
    input.take(LIMIT as u64+1).read_to_end(&mut bytes).map_err(|_|"sandbox-pipe-read")?;
    if bytes.len()>LIMIT{return Err("sandbox-pipe-output-limit");}
    Ok(bytes)
}
