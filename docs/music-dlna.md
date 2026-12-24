# Music: DLNA public radio

On Windows, open **Music settings → Playback & desktop → DLNA speakers**. Choose **Find speakers**, pick a speaker on your trusted private network and select a public INK station. **Cast [station] to [speaker]** sends the playback request. **Stop casting** stops the session without changing local playback.

- Finding speakers is manual. Opening Settings only reads TSUGI’s in-memory cast status. The lookup is limited to RFC 1918 IPv4 replies to a short, one-hop SSDP search. Device descriptions and AVTransport requests stay on the replying peer's numeric IP and exact allowed HTTP origin. Redirects, proxies, and XML DTDs are disabled.
- The receiver fetches the public station directly. It needs internet access and support for the station’s HTTPS and audio format. A device accepting the Play command is not proof that sound came out; use the receiver itself to confirm.
- TSUGI does not share local files, connected music-server libraries, add-on URLs or credentials. This is radio casting, not system-wide casting or Chromecast. It creates no listener or router port mapping. A receiver can keep playing after TSUGI exits; stop it on the device if the app has closed.
- TSUGI does not advertise itself as a receiver. Standard AVTransport control does not authenticate the device invoking SetAVTransportURI. A generic receiver on a LAN would need a separate, explicit pairing design with permission scoped to one sender and strict media-source authorization. No always-on unauthenticated controls or URL fetcher were added.

## Protocol and checks

The [OCF MediaRenderer specification](https://openconnectivity.org/developer/specifications/upnp-resources/upnp/mediaserver1-and-mediarenderer1/) and [Sony's pinned AVTransport example](https://github.com/sonydevworld/audio_control_api_examples/blob/0d2c57cd086fba7b90a6673957a101113f70b4f0/DLNA/AVTransport/play_file.adoc) define the discovery and SetAVTransportURI/Play flow. Native tests check peer and description confinement, invalid IPC input, and setup/Play/Stop against a loopback SOAP renderer. The browser fixture checks the Windows bridge flow and settings layout; neither fixture replaces a real consumer receiver test.
