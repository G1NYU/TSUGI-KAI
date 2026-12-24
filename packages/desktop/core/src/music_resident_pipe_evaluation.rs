// Test-only adapter evaluation: real pinned Python resolver, loopback media,
// bounded framed output, and TSUGI's existing progressive native decoder.
#[cfg(all(windows, target_arch = "x86_64"))]
mod resident_pipe {
    use super::*;
    use std::path::PathBuf;
    use std::process::{Child, ChildStdin, Command, Stdio};

    const CHUNK: usize = 16 * 1024;
    const NEXT_ATOM: &[u8] = b"\x00\x00\x00\x0cfreeNEXT";
    const OPUS: &[u8] = include_bytes!("../tests/fixtures/progressive-tone.webm");
    const PIPE_FAILURE: &str = "Resident evaluation transfer failed.";

    struct Frame {
        kind: u8,
        request: u32,
        data: Vec<u8>,
    }

    fn read_frame(reader: &mut impl Read) -> Result<Frame, &'static str> {
        let mut header = [0; 9];
        reader.read_exact(&mut header).map_err(|_| PIPE_FAILURE)?;
        let request = u32::from_be_bytes(header[1..5].try_into().unwrap());
        let length = u32::from_be_bytes(header[5..9].try_into().unwrap()) as usize;
        if !matches!((header[0], length), (b'R', 2) | (b'L' | b'D', 8) | (b'E', 0))
            && !(header[0] == b'B' && (1..=CHUNK).contains(&length))
        {
            return Err(PIPE_FAILURE);
        }
        let mut data = vec![0; length];
        reader.read_exact(&mut data).map_err(|_| PIPE_FAILURE)?;
        Ok(Frame { kind: header[0], request, data })
    }

    struct Pipe {
        child: Child,
        input: ChildStdin,
        frames: Option<Receiver<Result<Frame, &'static str>>>,
        reader: Option<JoinHandle<()>>,
        job: Option<crate::read_runtime::ReadJob>,
        port: u16,
    }

    impl Pipe {
        fn start() -> Self {
            let python = std::env::var_os("TSUGI_RESIDENT_EVALUATION_PYTHON")
                .expect("explicit pinned Python runtime for research fixtures");
            let script = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("../scripts/evaluate-resident-music-pipe.py");
            let job = crate::read_runtime::ReadJob::new().expect("contain research worker");
            let mut child = Command::new(python).args(["-I", "-B"])
                .arg(script).arg("--worker").stdin(Stdio::piped())
                .stdout(Stdio::piped()).stderr(Stdio::null()).spawn().expect("launch research worker");
            if job.attach(&child).is_err() {
                let _ = child.kill();
                let _ = child.wait();
                panic!("attach research worker to job");
            }
            let input = child.stdin.take().unwrap();
            let mut output = child.stdout.take().unwrap();
            let (send, receive) = mpsc::sync_channel(4);
            let reader = thread::spawn(move || loop {
                let frame = read_frame(&mut output);
                let stop = frame.is_err();
                if send.send(frame).is_err() || stop { break; }
            });
            let mut pipe = Self { child, input, frames: Some(receive), reader: Some(reader), job: Some(job), port: 0 };
            let ready = pipe.next().expect("pinned resolver ready");
            assert_eq!((ready.kind, ready.request), (b'R', 0));
            pipe.port = u16::from_be_bytes(ready.data.try_into().unwrap());
            assert_ne!(pipe.port, 0);
            pipe
        }

        fn next(&self) -> Result<Frame, &'static str> {
            self.frames.as_ref().unwrap().recv_timeout(Duration::from_secs(12))
                .map_err(|_| PIPE_FAILURE)?
        }

        fn select(&mut self, request: u32, track: &str) -> Incoming {
            writeln!(self.input, "{request} {track}").unwrap();
            self.input.flush().unwrap();
            Incoming { request, audio: ProgressiveAudio::new(), count: 0, length: None, terminal: false }
        }

        fn release(&self) {
            let response = agent().get(format!("http://127.0.0.1:{}/release", self.port))
                .call().expect("release provider fixture gate");
            assert_eq!(response.status().as_u16(), 204);
        }

        fn expect_exit(&mut self, success: bool) {
            let deadline = Instant::now() + Duration::from_secs(4);
            loop {
                if let Some(status) = self.child.try_wait().unwrap() {
                    assert_eq!(status.success(), success);
                    return;
                }
                assert!(Instant::now() < deadline, "resident evaluation did not exit");
                thread::sleep(Duration::from_millis(10));
            }
        }

        fn quit(&mut self) {
            writeln!(self.input, "quit").unwrap();
            self.input.flush().unwrap();
            self.expect_exit(true);
        }
    }

    impl Drop for Pipe {
        fn drop(&mut self) {
            self.frames.take();
            self.job.take();
            let _ = self.child.kill();
            let _ = self.child.wait();
            if let Some(reader) = self.reader.take() { let _ = reader.join(); }
        }
    }

    struct Incoming {
        request: u32,
        audio: Arc<ProgressiveAudio>,
        count: u64,
        length: Option<u64>,
        terminal: bool,
    }

    impl Incoming {
        fn apply(&mut self, frame: Frame) -> Result<bool, &'static str> {
            if self.terminal || frame.request != self.request { return Err(PIPE_FAILURE); }
            match frame.kind {
                b'B' => {
                    self.count += frame.data.len() as u64;
                    if self.count > MAX_MEDIA || self.length.is_some_and(|len| self.count > len) {
                        return Err(PIPE_FAILURE);
                    }
                    self.audio.append(&frame.data)?;
                    Ok(false)
                }
                b'L' => {
                    let len = u64::from_be_bytes(frame.data.try_into().map_err(|_| PIPE_FAILURE)?);
                    if self.length.is_some() || len < self.count || len == 0 || len > MAX_MEDIA {
                        return Err(PIPE_FAILURE);
                    }
                    self.length = Some(len);
                    self.audio.set_length(len);
                    Ok(false)
                }
                b'D' => {
                    let len = u64::from_be_bytes(frame.data.try_into().map_err(|_| PIPE_FAILURE)?);
                    if self.length != Some(len) || self.count != len { return Err(PIPE_FAILURE); }
                    self.audio.finish(None);
                    self.terminal = true;
                    Ok(true)
                }
                _ => Err(PIPE_FAILURE),
            }
        }

        fn step(&mut self, pipe: &Pipe) -> Result<bool, &'static str> {
            let result = pipe.next().and_then(|frame| self.apply(frame));
            if result.is_err() {
                self.audio.finish(Some(PIPE_FAILURE));
                self.terminal = true;
            }
            result
        }

        fn complete(&mut self, pipe: &Pipe) {
            while !self.step(pipe).unwrap() {}
            assert!(self.audio.verified());
        }

        fn wait_ready(&mut self, pipe: &Pipe) {
            while !self.audio.ready() {
                assert!(!self.step(pipe).unwrap(), "transfer ended before progressive readiness");
            }
            assert!(!self.audio.verified());
        }
    }

    impl Drop for Incoming {
        fn drop(&mut self) {
            if !self.terminal { self.audio.finish(Some(CANCELLED)); }
        }
    }

    fn assert_second(audio: &ProgressiveAudio) {
        assert!(audio.verified());
        let mut expected = MEDIA.to_vec();
        expected.extend_from_slice(NEXT_ATOM);
        assert_eq!(audio.length(), Some(expected.len() as u64));
        let mut reconstructed = Vec::new();
        while reconstructed.len() < expected.len() {
            let (part, _) = audio.read(reconstructed.len() as u64, FIRST).unwrap();
            assert!(!part.is_empty());
            reconstructed.extend_from_slice(&part);
        }
        assert_eq!(reconstructed, expected);
    }

    #[test]
    #[ignore = "requires pinned Python library and libmpv research CI"]
    fn real_resident_library_decodes_before_eof_and_reuses_worker() {
        let library = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../vendor/x86_64/libmpv-2.dll").canonicalize().unwrap();
        let _vulkan = unsafe { libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll")) }.unwrap();
        let mut pipe = Pipe::start();
        let started = Instant::now();
        let mut first = pipe.select(1, "first");
        first.wait_ready(&pipe);
        let ready_ms = started.elapsed().as_millis();
        let source = Source::from_progressive(Arc::clone(&first.audio));
        let mpv = Session::prepare_decoder(&library).unwrap();
        unsafe { music_stream::register(&mpv, &source).unwrap(); }
        mpv.command(&["loadfile", "tsugi-audio://track", "replace"]).unwrap();
        let position = || mpv.get_property("time-pos", Kind::Double).and_then(|v| v.as_f64());
        let deadline = Instant::now() + Duration::from_secs(3);
        while Instant::now() < deadline {
            mpv.wait_event(0.02, |_| false);
            if position().is_some_and(|p| p > 0.05) { break; }
        }
        let advanced = position().is_some_and(|p| p > 0.05) && !first.audio.verified();
        pipe.release();
        assert!(advanced, "decoder must advance before provider releases remaining bytes");
        println!("RESIDENT PIPE: spool ready {ready_ms} ms, decoder advance {} ms (fixture)", started.elapsed().as_millis());
        first.complete(&pipe);
        assert_complete(&first.audio);
        mpv.command(&["seek", "12", "absolute", "exact"]).unwrap();
        let deadline = Instant::now() + Duration::from_secs(3);
        while Instant::now() < deadline {
            mpv.wait_event(0.02, |_| false);
            if position().is_some_and(|p| p >= 11.5) { break; }
        }
        assert!(position().is_some_and(|p| p >= 11.5));
        drop(mpv);
        let mut second = pipe.select(2, "second");
        second.complete(&pipe);
        assert_second(&second.audio);
        let mut denied = pipe.select(3, "deny");
        assert_eq!(denied.step(&pipe), Err(PIPE_FAILURE));
        assert!(!denied.audio.ready() && !denied.audio.verified());
        pipe.expect_exit(false);
    }

    #[test]
    #[ignore = "requires pinned Python library and libmpv research CI"]
    fn real_resident_library_decodes_unknown_length_opus_before_eof() {
        let library = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../vendor/x86_64/libmpv-2.dll").canonicalize().unwrap();
        let _vulkan = unsafe { libloading::Library::new(library.with_file_name("vulkan").join("vulkan-1.dll")) }.unwrap();
        let mut pipe = Pipe::start();
        let started = Instant::now();
        let mut selected = pipe.select(1, "opus");
        selected.wait_ready(&pipe);
        assert_eq!(selected.length, None, "no transport length before EOF");
        assert_eq!(selected.audio.length(), None);
        let ready_ms = started.elapsed().as_millis();
        let source = Source::from_progressive(Arc::clone(&selected.audio));
        let mpv = Session::prepare_decoder(&library).unwrap();
        unsafe { music_stream::register(&mpv, &source).unwrap(); }
        mpv.command(&["loadfile", "tsugi-audio://track", "replace"]).unwrap();
        let position = || mpv.get_property("time-pos", Kind::Double).and_then(|v| v.as_f64());
        let deadline = Instant::now() + Duration::from_secs(3);
        while Instant::now() < deadline {
            mpv.wait_event(0.02, |_| false);
            if position().is_some_and(|p| p > 0.05) { break; }
        }
        let advanced = position().is_some_and(|p| p > 0.05) && !selected.audio.verified();
        pipe.release();
        assert!(advanced, "Opus decoder must advance before provider releases remaining bytes");
        println!("RESIDENT OPUS PIPE: spool ready {ready_ms} ms, decoder advance {} ms (fixture)", started.elapsed().as_millis());
        selected.complete(&pipe);
        assert_eq!(selected.length, Some(OPUS.len() as u64));
        assert_eq!(selected.audio.length(), Some(OPUS.len() as u64));
        let mut reconstructed = Vec::new();
        while reconstructed.len() < OPUS.len() {
            let (part, _) = selected.audio.read(reconstructed.len() as u64, FIRST).unwrap();
            assert!(!part.is_empty());
            reconstructed.extend_from_slice(&part);
        }
        assert_eq!(reconstructed, OPUS);
        mpv.command(&["seek", "12", "absolute", "exact"]).unwrap();
        let deadline = Instant::now() + Duration::from_secs(3);
        while Instant::now() < deadline {
            mpv.wait_event(0.02, |_| false);
            if position().is_some_and(|p| p >= 11.5) { break; }
        }
        assert!(position().is_some_and(|p| p >= 11.5));
        drop(mpv);
        pipe.quit();
    }

    #[test]
    #[ignore = "requires pinned private runtime research CI"]
    fn compare_cold_selection_and_idle_initialized_resolver() {
        let mut cold_ms = Vec::new();
        let mut warm_ms = Vec::new();
        let mut startup_ms = Vec::new();
        for trial in 0..3 {
            // Measure the same original, ungated media through the same pipe.
            let clicked = Instant::now();
            let mut cold = Pipe::start();
            startup_ms.push(clicked.elapsed().as_millis());
            let mut selection = cold.select(1, "second");
            selection.wait_ready(&cold);
            cold_ms.push(clicked.elapsed().as_millis());
            selection.complete(&cold);
            assert_second(&selection.audio);
            cold.quit();

            let mut warm = Pipe::start();
            // Idle initialization must emit no audio, and must not consume a track.
            thread::sleep(Duration::from_millis(200));
            assert!(matches!(warm.frames.as_ref().unwrap().try_recv(), Err(mpsc::TryRecvError::Empty)));
            let clicked = Instant::now();
            let mut selection = warm.select(1, "second");
            selection.wait_ready(&warm);
            warm_ms.push(clicked.elapsed().as_millis());
            selection.complete(&warm);
            assert_second(&selection.audio);
            warm.quit();
            println!("RESIDENT WARMUP trial {}: launch-to-ready {} ms, cold click-to-spool {} ms, warm click-to-spool {} ms (fixture)", trial + 1, startup_ms[trial], cold_ms[trial], warm_ms[trial]);
        }
        cold_ms.sort_unstable();
        warm_ms.sort_unstable();
        startup_ms.sort_unstable();
        println!("RESIDENT WARMUP median: launch-to-ready {} ms, cold click-to-spool {} ms, warm click-to-spool {} ms (fixture)", startup_ms[1], cold_ms[1], warm_ms[1]);
    }

    #[test]
    #[ignore = "requires pinned Python library research CI"]
    fn cancellation_and_new_worker_cannot_reuse_old_audio() {
        let mut old = Pipe::start();
        let mut selected = old.select(1, "first");
        selected.wait_ready(&old);
        let abandoned = Arc::clone(&selected.audio);
        drop(selected);
        drop(old);
        assert!(!abandoned.verified() && abandoned.failure().is_some());
        let mut fresh = Pipe::start();
        let mut next = fresh.select(1, "second");
        next.complete(&fresh);
        assert_second(&next.audio);
        fresh.quit();
    }

    #[test]
    #[ignore = "requires pinned Python library research CI"]
    fn truncated_upstream_response_is_never_verified() {
        let mut pipe = Pipe::start();
        let mut selected = pipe.select(1, "short");
        loop {
            match selected.step(&pipe) {
                Ok(false) => (),
                Ok(true) => panic!("truncated transfer was accepted"),
                Err(_) => break,
            }
        }
        assert!(!selected.audio.verified() && selected.audio.failure().is_some());
        pipe.expect_exit(false);
    }

    #[test]
    fn malformed_or_stale_frames_fail_closed() {
        let mut malformed = &[b'B', 0, 0, 0, 1, 0, 0, 0x40, 1][..];
        assert!(read_frame(&mut malformed).is_err());
        let mut incoming = Incoming { request: 2, audio: ProgressiveAudio::new(), count: 0, length: None, terminal: false };
        assert!(incoming.apply(Frame { kind: b'B', request: 1, data: vec![1] }).is_err());
        assert!(incoming.apply(Frame { kind: b'D', request: 2, data: 1u64.to_be_bytes().to_vec() }).is_err());
        assert!(!incoming.audio.verified() && !incoming.audio.ready());
    }
}
