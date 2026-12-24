# Offline voices in TSUGI Reader

Open a text Light Novel or a reflowable EPUB, then **Reading settings → Audio → Download Pocket voices**. This optional, approximately 77 MB download provides Eve and Michael (US English). **Download 6 more voices** adds Jane, Mary and George (US) plus Anna, Charles and Paul (UK) in a separate 6,650,208-byte download. Existing Pocket installations do not download the model again. All eight voices use the same pinned 6.9M English model.

Select a voice and preview it without moving your place, or choose **Read aloud**. Pocket briefly buffers and keeps rendering ahead of playback; it does not wait to prepare the chapter. In the December 13 follow-up, if a later paragraph is not ready yet, the reader waits and continues instead of stopping the session. A slower reading rate can give the engine more time to generate the next paragraph. Speed and voice can be set for all reading or just the current title. Reader never invokes system speech. Fixed-layout EPUBs and PDFs do not gain narration.

**Follow spoken text** is on by default in Audio. Scrolling, paging manually, or selecting text pauses following without interrupting narration. The footer arrow toggles following again; the Audio checkbox sets the default for Books and Light Novels. Paginated EPUBs follow by turning to the visible spread; scrolling layouts keep the spoken passage in the reading area.

The pack runs on Windows x86-64-v3 with OS-enabled AVX. Installation requires a network connection; narration does not. The runtime receives text through a private pipe, returns mono PCM through another pipe, and uses only the listed voice presets. It does not expose a server or write passages or generated audio to disk.

## Upgrading from a build with Kokoro

Kokoro is no longer available. Opening an eligible Reader frees only the old app-owned download cache, without touching saved books, preferences, reading positions, or Pocket files. An old Kokoro selection inherits the current Pocket setting (default Eve); previously selected Pocket voices and reading speeds remain. Nothing automatically downloads. Removing Pocket later frees its base pack and any extra voices, not reading data.

## Credits and pinned assets

- [Kyutai Pocket TTS runtime v4.0.1](https://github.com/kyutai-labs/pocket-tts/releases/tag/v4.0.1), MIT. The runtime license is saved with the pack.
- [Kyutai Pocket TTS no-cloning English 6.9M model and precomputed embeddings](https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/tree/0fc18535ef60b43603130f82832a2b6dbbe6b04b/languages/english_7m_2026-10), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). TSUGI adapts the configuration to use local files; the executable and all model, tokenizer and voice bytes are pinned and verified.
- Kyutai's [VCTK voice samples](https://huggingface.co/kyutai/tts-voices#vctk) from the University of Edinburgh [CSTR VCTK Corpus](https://datashare.ed.ac.uk/handle/10283/3443), CC BY 4.0: Eve p361, Jane p339, Mary p333, Michael p360, George p315, Anna p228, Charles p254, Paul p259. No voice-cloning option is exposed.

## Continuous reading acceptance

The [December 13 Reader feedback](design/2026-12-13-installed-feedback.md) requires the toolbar’s Read Aloud session to continue past the first paragraph. Explicit selected-text reading remains separate. Verify continuation, highlight, pause and resume through the Reader, not only voice generation.
