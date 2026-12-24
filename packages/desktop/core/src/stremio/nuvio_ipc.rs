//! Development-only bounded duplex protocol for the isolated Nuvio worker.
//! It grants no network or playback authority. The native supervisor supplies
//! the exact current review permit and owns process termination and admission.
use serde::Deserialize;
use serde_json::json;
use std::io::{Read, Write};

pub const MAX_FRAME: usize = 512 * 1024;
const MAX_TEXT: usize = 64 * 1024;
const MAX_URL: usize = 4096;
const MAX_GETS: u32 = 4;
type Result<T> = std::result::Result<T, &'static str>;

/// Length prefix is unsigned big-endian. Reject zero, oversize and truncated
/// frames before allocation; clean EOF is distinguished from partial EOF.
pub fn read_frame(mut input: impl Read) -> Result<Option<Vec<u8>>> {
    let mut prefix = [0;4];
    loop {
        match input.read(&mut prefix[..1]) {
            Ok(0) => return Ok(None),
            Ok(1) => break,
            Err(e) if e.kind()==std::io::ErrorKind::Interrupted => continue,
            _ => return Err("ipc-read"),
        }
    }
    input.read_exact(&mut prefix[1..]).map_err(|_|"ipc-truncated")?;
    let len=u32::from_be_bytes(prefix) as usize;
    if len==0||len>MAX_FRAME { return Err("ipc-frame-limit"); }
    let mut bytes=vec![0;len];
    input.read_exact(&mut bytes).map_err(|_|"ipc-truncated")?;
    Ok(Some(bytes))
}
pub fn write_frame(mut output: impl Write, bytes: &[u8]) -> Result<()> {
    if bytes.is_empty()||bytes.len()>MAX_FRAME { return Err("ipc-frame-limit"); }
    output.write_all(&(bytes.len() as u32).to_be_bytes()).and_then(|_|output.write_all(bytes))
        .and_then(|_|output.flush()).map_err(|_|"ipc-write")
}

#[derive(Deserialize)]
#[serde(tag="kind",rename_all="kebab-case",deny_unknown_fields)]
enum Message {
    Get { version:u32,id:u32,url:String },
    Result { version:u32,payload:String },
}
pub enum Step { Reply(Vec<u8>), Result(Vec<u8>) }

/// At most four serial GET requests (including broker refusals) followed by
/// one final payload. Any malformed, reordered, or extra frame poisons the
/// session. Keep the final payload as original JSON bytes so the result
/// admission parser still detects duplicate fields and ambiguous headers.
pub struct Session { next:u32, terminal:bool }
impl Session {
    pub fn new()->Self { Self{next:1,terminal:false} }
    pub fn handle(&mut self,bytes:&[u8],get:impl FnOnce(&str)->Result<Vec<u8>>)->Result<Step> {
        if self.terminal { return Err("ipc-terminal"); }
        // Only a valid GET reopens the session, including a broker refusal.
        self.terminal=true;
        if bytes.is_empty()||bytes.len()>MAX_FRAME { return Err("ipc-frame-limit"); }
        let message:Message=serde_json::from_slice(bytes).map_err(|_|"ipc-message")?;
        match message {
            Message::Get{version:1,id,url} if id==self.next&&id<=MAX_GETS
                && !url.is_empty()&&url.len()<=MAX_URL => {
                self.next+=1;
                let result=get(&url).ok().filter(|body|body.len()<=MAX_TEXT)
                    .and_then(|body|String::from_utf8(body).ok());
                // Deliberately text-only. Never include network error strings,
                // request URLs, headers, credentials or exceptions in replies.
                let reply=match result {
                    Some(body)=>json!({"version":1,"kind":"get-result","id":id,"ok":true,"body":body}),
                    None=>json!({"version":1,"kind":"get-result","id":id,"ok":false}),
                };
                let encoded=serde_json::to_vec(&reply).map_err(|_|"ipc-reply")?;
                if encoded.len()>MAX_FRAME { return Err("ipc-frame-limit"); }
                self.terminal=false;
                Ok(Step::Reply(encoded))
            }
            Message::Result{version:1,payload} if !payload.is_empty()&&payload.len()<=MAX_TEXT=>
                Ok(Step::Result(payload.into_bytes())),
            _=>Err("ipc-message"),
        }
    }
}
impl Default for Session { fn default()->Self { Self::new() } }

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;
    fn get(id:u32)->Vec<u8>{serde_json::to_vec(&json!({"version":1,"kind":"get","id":id,"url":"https://fixture.example.invalid/test"})).unwrap()}
    fn no_network(_: &str)->Result<Vec<u8>> { panic!("unexpected transport") }
    #[test]
    fn framed_roundtrip_and_bounded_allocation() {
        let mut wire=vec![];
        write_frame(&mut wire,b"hello").unwrap();
        write_frame(&mut wire,b"world").unwrap();
        let mut input=wire.as_slice();
        assert_eq!(read_frame(&mut input).unwrap().unwrap(),b"hello");
        assert_eq!(read_frame(&mut input).unwrap().unwrap(),b"world");
        assert!(read_frame(&mut input).unwrap().is_none());
        for (bytes,error) in [(&[0u8][..],"ipc-truncated"),(&[0u8,0,0,0][..],"ipc-frame-limit"),
            (&[0u8,8,0,1][..],"ipc-frame-limit"),(&[0u8,0,0,2,1][..],"ipc-truncated")] {
            assert_eq!(read_frame(bytes).err(),Some(error));
        }
        assert!(write_frame(Vec::new(),&[]).is_err());
        assert!(write_frame(Vec::new(),&vec![0;MAX_FRAME+1]).is_err());
    }
    #[test]
    fn serial_text_only_budget_and_sanitized_refusal() {
        let mut s=Session::new();
        for n in 1..=4 {
            let Step::Reply(reply)=s.handle(&get(n),|url|{
                assert_eq!(url,"https://fixture.example.invalid/test");
                match n {1=>Ok(b"fixture".to_vec()),2=>Err("sensitive detail"),3=>Ok(vec![0xff]),_=>Ok(vec![0;MAX_TEXT+1])}
            }).unwrap() else {panic!("expected reply")};
            let value:Value=serde_json::from_slice(&reply).unwrap();
            assert_eq!(value["id"],n);
            if n==1 {assert_eq!(value["body"],"fixture");assert_eq!(value["ok"],true);}
            else {assert_eq!(value,json!({"version":1,"kind":"get-result","id":n,"ok":false}));}
        }
        assert!(s.handle(&get(5),no_network).is_err());
        assert!(s.handle(&get(1),no_network).is_err());
    }
    #[test]
    fn strict_messages_and_final_payload_are_not_reparsed_or_reusable() {
        for raw in [
            r#"{"version":1,"kind":"get","id":2,"url":"https://example.invalid"}"#,
            r#"{"version":1,"kind":"get","id":1,"id":1,"url":"https://example.invalid"}"#,
            r#"{"version":1,"kind":"get","id":1,"url":"https://example.invalid","method":"POST"}"#,
            r#"{"version":2,"kind":"get","id":1,"url":"https://example.invalid"}"#,
            r#"{"version":1,"kind":"result","payload":{}}"#,
        ] {
            let mut s=Session::new();
            assert!(s.handle(raw.as_bytes(),no_network).is_err(),"{raw}");
            assert!(s.handle(&get(1),no_network).is_err());
        }
        let raw=r#"{"version":1,"streams":[],"streams":[]}"#;
        let final_message=serde_json::to_vec(&json!({"version":1,"kind":"result","payload":raw})).unwrap();
        let mut s=Session::new();
        let Step::Result(payload)=s.handle(&final_message,no_network).unwrap()else{panic!("expected result")};
        assert_eq!(payload,raw.as_bytes());
        assert!(super::super::nuvio_result::parse(&payload).is_err());
        assert!(s.handle(&final_message,no_network).is_err());
    }
}
