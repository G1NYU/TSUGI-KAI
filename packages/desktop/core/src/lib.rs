pub mod bridge;
pub mod community;
#[cfg(windows)]
pub mod github_progress_export;
pub mod read_engines;
#[cfg(windows)]
pub mod backup_store;
#[cfg(windows)]
pub mod release_check;
#[cfg(windows)]
pub mod release_download;
#[cfg(windows)]
pub mod portable_package;
pub mod discord;
#[cfg(windows)]
pub mod discord_account;
pub mod downloads;
pub mod deezer_metadata;
pub mod dlna;
pub mod external;
pub mod licenses;
pub mod logs;
pub mod mpv;
pub mod music_audio;
mod music_gapless;
pub mod music_network;
mod music_resolver;
#[cfg(any(windows, test))]
mod vault_playlist;
mod music_stream;
mod soundcloud;
#[cfg(any(windows, test))]
mod story_catalogue;
pub mod now_playing;
pub mod playback;
pub mod player;
#[cfg(windows)]
pub mod read_runtime;
#[cfg(windows)]
pub mod read_redo;
#[cfg(windows)]
pub mod read_redo_session;
#[cfg(windows)]
pub mod read_redo_library;
#[cfg(windows)]
pub mod read_redo_dispatch;
#[cfg(windows)]
pub mod read_redo_repositories;
#[cfg(windows)]
pub mod reader_pocket;
#[cfg(any(windows, test))]
pub mod read_tracker_provider;
#[cfg(windows)]
pub mod read_checkpoint;
pub mod render;
pub mod sound;
pub mod thumbnails;
pub mod upscale;
pub mod musicbrainz;
pub mod media_planner;
pub mod youtube;
mod youtube_catalogue_radio;
mod youtube_moods;
mod youtube_pages;
pub mod torbox;
pub mod stremio;
#[cfg(windows)]
pub mod subtitle_fonts;
pub mod vault_gateway;
#[cfg(windows)]
pub mod vault_engine;
#[cfg(windows)]
pub mod media_tools;

#[cfg(test)]
pub(crate) mod test_http;

#[cfg(any(windows, test))]
pub mod trakt_hype;
#[cfg(any(windows, test))]
pub mod trakt;
