//! Desktop-owned Redo dispatch. The renderer cannot supply parser paths,
//! locators, raw URLs, native sessions or filesystem locations.
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use serde_json::{json, Value};

use crate::read_engines::{EngineCatalogueMode, RedoAction, RedoRegistry};
use crate::read_redo::{self, PackagedSession};
use crate::read_redo_library::{LibraryStore, SavedReader};
use crate::read_redo_session::{CatalogueMode, Chapter, ReplyData, SessionRequest, Title};
use crate::read_runtime::PageImage;

const INVALID: &str = "Invalid Redo Reader response.";
const REOPEN: &str = "Open the Redo catalogue or saved title again.";
const CHANGED: &str = "Reading session changed. Open the chapter again.";

pub enum RedoResponse {
    Data(Value),
    Image { image: PageImage, index: usize, session: String },
    Cover { image: PageImage, id: String },
}

#[derive(Default)]
pub struct RedoController {
    session: Option<(String, PackagedSession)>,
    library: Option<LibraryStore>,
    cursor: Option<Cursor>,
    update_stopping: bool,
}

struct Cursor {
    mode: EngineCatalogueMode,
    query: Option<String>,
    page: u32,
    next: bool,
    result: Value,
}

fn identity(kind: &str, id: &str) -> Value {
    json!({"kind":kind,"engine":"kotatsu-redo","id":id})
}

fn title(value: Title) -> Value {
    json!({"identity":identity("manga",&value.id),"title":value.title,
        "authors":value.authors,"contentRating":value.content_rating,"state":value.state})
}

fn chapter(value: Chapter) -> Value {
    json!({"identity":identity("chapter",&value.id),"title":value.title,"number":value.number,
        "volume":value.volume,"branch":value.branch,"scanlator":value.scanlator})
}

fn saved(store: &LibraryStore, library_only: bool) -> Value {
    let rows = store.rows(library_only).into_iter().map(|row| json!({
        "identity":identity("manga",&row.id),"title":row.title,"inLibrary":row.in_library,
        "lastChapter":row.last_chapter.as_deref().map(|id| identity("chapter",id)),
        "progress":row.progress
    })).collect::<Vec<_>>();
    json!({"engine":"kotatsu-redo","items":rows})
}

fn required_library(store: Option<&mut LibraryStore>) -> Result<&mut LibraryStore, &'static str> {
    store.ok_or("Redo library is unavailable.")
}

fn image(mime: &str, bytes: Vec<u8>) -> Result<PageImage, &'static str> {
    let mime = match mime {
        "image/png" => "image/png", "image/jpeg" => "image/jpeg",
        "image/gif" => "image/gif", "image/webp" => "image/webp",
        _ => return Err(INVALID),
    };
    Ok(PageImage { mime, bytes })
}

fn dispatch(reader: &mut SavedReader, library: Option<&mut LibraryStore>, cursor: &mut Option<Cursor>,
    action: RedoAction, stopped: &AtomicBool) -> Result<RedoResponse, &'static str> {
    if stopped.load(Ordering::Acquire) { return Err(CHANGED); }
    let result = match action {
        RedoAction::Catalogue { source, page, mode, query } => {
            let request = if page == 1 {
                SessionRequest::First { mode: match mode {
                    EngineCatalogueMode::Popular => CatalogueMode::Popular,
                    EngineCatalogueMode::Latest => CatalogueMode::Latest,
                    EngineCatalogueMode::Search => CatalogueMode::Search,
                }, query: query.clone() }
            } else {
                let previous = cursor.as_ref().filter(|c| c.mode == mode && c.query == query).ok_or(REOPEN)?;
                if previous.page == page { return Ok(RedoResponse::Data(previous.result.clone())); }
                if previous.page.checked_add(1) != Some(page) || !previous.next { return Err(REOPEN); }
                SessionRequest::Next
            };
            let ReplyData::Catalogue { items, next_offset } = reader.catalogue(request, stopped)?
                else { return Err(INVALID); };
            let next = next_offset.is_some() && page < 10_000;
            let result = json!({"engine":"kotatsu-redo","source":identity("source",&source),
                "items":items.into_iter().map(title).collect::<Vec<_>>(),
                "nextPage":next.then_some(page+1)});
            *cursor = Some(Cursor { mode, query, page, next, result: result.clone() });
            result
        }
        RedoAction::Manga { id } => {
            let store = required_library(library)?;
            let ReplyData::Details { title: value, description, chapters } = reader.details(&id, store, stopped)?
                else { return Err(INVALID); };
            json!({"title":title(value),"description":description,
                "chapters":chapters.into_iter().map(chapter).collect::<Vec<_>>(),
                "saved":store.rows(true).iter().any(|row| row.id == id)})
        }
        RedoAction::Cover { id } => {
            let (ReplyData::CoverImage { mime, .. }, bytes) = reader.cover(&id,required_library(library)?,stopped)?
                else { return Err(INVALID); };
            return Ok(RedoResponse::Cover { image:image(&mime,bytes)?, id });
        }
        RedoAction::SetLibrary { id, in_library } => {
            reader.set_library(&id,in_library,required_library(library)?,stopped)?;
            json!({"identity":identity("manga",&id),"inLibrary":in_library})
        }
        RedoAction::Chapter { id } => {
            let (manga, _) = id.rsplit_once(':').ok_or(INVALID)?;
            let open = reader.open_chapter(manga,&id,required_library(library)?,stopped)?;
            json!({"identity":identity("chapter",&open.id),"session":open.session,
                "pageCount":open.page_count,"resume":open.resume})
        }
        RedoAction::Page { id, session, index } => {
            let (ReplyData::Image { mime, .. }, bytes) = reader.page(&id,&session,index,stopped)?
                else { return Err(INVALID); };
            return Ok(RedoResponse::Image { image: image(&mime,bytes)?, index, session });
        }
        RedoAction::Progress { id, session, index, finished } =>
            serde_json::to_value(reader.progress(&id,&session,index,finished,required_library(library)?,stopped)?)
                .map_err(|_| INVALID)?,
        RedoAction::CloseChapter { id, session } =>
            json!({"closed":reader.close_chapter(&id,&session,stopped)?}),
        RedoAction::Saved { library_only } => saved(required_library(library)?,library_only),
    };
    Ok(RedoResponse::Data(result))
}

fn source_for(action: &RedoAction) -> Result<&str, &'static str> {
    let source = match action {
        RedoAction::Catalogue { source, .. } => source,
        RedoAction::Manga { id } | RedoAction::Cover { id } | RedoAction::SetLibrary { id, .. }
        | RedoAction::Chapter { id } | RedoAction::Page { id, .. } | RedoAction::Progress { id, .. }
        | RedoAction::CloseChapter { id, .. } => id.split_once(':').ok_or(INVALID)?.0,
        RedoAction::Saved { .. } => return Err(INVALID),
    };
    if crate::read_engines::valid_redo_source_id(source) { Ok(source) } else { Err(INVALID) }
}

impl RedoController {
    pub fn has_open_chapter(&mut self) -> bool {
        self.session.as_mut().is_some_and(|(_, owner)| owner.reader().has_open_chapter())
    }

    pub fn shutdown_for_update(&mut self) -> Result<(), &'static str> {
        if self.has_open_chapter() { return Err("Close the Kotatsu chapter before installing the update."); }
        if let Some((_, owner)) = &mut self.session {
            self.update_stopping = true;
            owner.reader().shutdown_for_update()?;
            self.session = None;
            self.cursor = None;
            self.update_stopping = false;
        }
        Ok(())
    }

    fn ensure_library(&mut self, root: &Path) -> Result<(), &'static str> {
        if self.library.is_none() { self.library = Some(LibraryStore::open(root)?); }
        Ok(())
    }

    pub fn execute(&mut self, action: RedoAction, read_tools: &Path, root: &Path, registry: &RedoRegistry,
        stopped: &AtomicBool) -> Result<RedoResponse, &'static str> {
        if stopped.load(Ordering::Acquire) { return Err(CHANGED); }
        if self.update_stopping {
            if self.session.as_mut().is_some_and(|(_, owner)| !owner.reader().update_exit_observed()) {
                return Err("Kotatsu is still closing. Try again shortly.");
            }
            self.session = None;
            self.cursor = None;
            self.update_stopping = false;
        }
        if let RedoAction::Saved { library_only } = &action {
            self.ensure_library(root)?;
            return Ok(RedoResponse::Data(saved(self.library.as_ref().ok_or(INVALID)?,*library_only)));
        }
        let source = source_for(&action)?;
        if !registry.supports(source) {
            return Err("This Kotatsu source is not supported by the bundled Reader.");
        }
        if matches!(&action, RedoAction::Manga { .. } | RedoAction::Cover { .. } | RedoAction::SetLibrary { .. }
            | RedoAction::Chapter { .. } | RedoAction::Progress { .. }) {
            self.ensure_library(root)?;
        }
        if self.session.as_mut().is_some_and(|(_, owner)| !owner.reader().is_live()) {
            self.session.take();
            self.cursor = None;
        }
        let current = self.session.as_ref().map(|(id, _)| id.as_str());
        if current != Some(source) {
            // Cover cards may appear across sources in the saved library. A
            // background cover must not replace the active reading worker.
            if let RedoAction::Cover { id } = &action {
                let library = required_library(self.library.as_mut())?;
                if !library.contains(id) { return Err(REOPEN); }
                let mut worker = read_redo::packaged_session(read_tools, root, registry, source, stopped)?;
                return dispatch(worker.reader(), Some(library), &mut None, action, stopped);
            }
            if matches!(&action, RedoAction::CloseChapter { .. }) {
                return Ok(RedoResponse::Data(json!({"closed":false})));
            }
            // Only explicit catalogue start or saved-title selection can
            // switch sources. Stale source actions cannot retire a worker.
            if !matches!(&action, RedoAction::Catalogue { page:1, .. })
                && !matches!(&action, RedoAction::Manga { id } if self.library.as_ref().is_some_and(|store| store.contains(id))) {
                return Err(REOPEN);
            }
            self.session.take();
            self.cursor = None;
            self.session = Some((source.to_owned(),
                read_redo::packaged_session(read_tools,root,registry,source,stopped)?));
        }
        dispatch(self.session.as_mut().ok_or(REOPEN)?.1.reader(),self.library.as_mut(),
            &mut self.cursor,action,stopped)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::read_redo_session::NativeSession;
    use crate::read_engines::REDO_REVIEWED_SOURCE;
    use std::{path::PathBuf, process::Command};

    struct Root(PathBuf);
    impl Drop for Root {
        fn drop(&mut self) { let _=std::fs::remove_dir_all(&self.0); }
    }

    fn result(value: RedoResponse) -> Value {
        match value { RedoResponse::Data(value)=>value, _=>panic!("expected metadata") }
    }

    #[test]
    fn stale_foreign_session_cannot_launch_a_source() {
        let wire = json!({"engine":"kotatsu-redo","apiVersion":2,"revision":"d036a84e90",
            "totalCount":1,"complete":true,"nodes":[{"identity":{"kind":"source",
            "engine":"kotatsu-redo","id":"ORIGINAL_HTML"},"name":"Original HTML","lang":"en",
            "contentType":"COMICS","upstreamBroken":false,"domains":["comic.example.org"]}]});
        let registry = crate::read_engines::redo_registry(&serde_json::to_vec(&wire).unwrap()).unwrap();
        let stopped = AtomicBool::new(false);
        let mut controller = RedoController::default();
        let absent = Path::new("not-used-by-session-only-actions");
        let chapter = "ORIGINAL_HTML:12:34".to_owned();
        let session = "redo-0123456789abcdef0123456789abcdef".to_owned();
        assert_eq!(controller.execute(RedoAction::Page { id:chapter.clone(), session:session.clone(), index:0 },
            absent, absent, &registry, &stopped).err(), Some(REOPEN));
        assert_eq!(result(controller.execute(RedoAction::CloseChapter { id:chapter, session },
            absent, absent, &registry, &stopped).unwrap())["closed"], false);
        assert!(controller.session.is_none());
        assert!(controller.cursor.is_none());
        assert!(controller.library.is_none());
    }

    #[test]
    #[ignore = "requires pinned offline JVM parser fixture"]
    fn qualified_operations_use_real_parser_and_preserve_local_progress() {
        let mut entropy=[0u8;16]; getrandom::fill(&mut entropy).unwrap();
        let name=entropy.iter().map(|b|format!("{b:02x}")).collect::<String>();
        let root=Root(std::env::temp_dir().join(format!("tsugi-redo-route-{name}")));
        let mut library=LibraryStore::open(&root.0).unwrap();
        let java=std::env::var_os("TSUGI_REDO_HOST_JAVA").unwrap();
        let cp=std::fs::read_to_string(std::env::var_os("TSUGI_REDO_HOST_CLASSPATH_FILE").unwrap()).unwrap();
        let mut command=Command::new(java);
        command.args(["-Xmx512m","-Djava.awt.headless=true","-cp"]).arg(cp.trim_end_matches(['\r','\n']))
            .arg("org.tsugi.reader.redo.host.RedoOfflineSessionMain").current_dir(&root.0)
            .env_remove("JAVA_TOOL_OPTIONS").env_remove("JDK_JAVA_OPTIONS").env_remove("_JAVA_OPTIONS").env_remove("CLASSPATH");
        let stopped=AtomicBool::new(false);
        let mut reader=SavedReader::new(NativeSession::start(&mut command,REDO_REVIEWED_SOURCE,&stopped).unwrap());
        let mut cursor=None;
        let catalogue=|page|RedoAction::Catalogue{source:REDO_REVIEWED_SOURCE.into(),page,mode:EngineCatalogueMode::Search,query:Some("Original".into())};
        let first=result(dispatch(&mut reader,None,&mut cursor,catalogue(1),&stopped).unwrap());
        assert_eq!(first["items"].as_array().unwrap().len(),2);
        assert_eq!(first["nextPage"],2);
        assert!(dispatch(&mut reader,None,&mut cursor,catalogue(3),&stopped).is_err());
        let second=result(dispatch(&mut reader,None,&mut cursor,catalogue(2),&stopped).unwrap());
        assert_eq!(second["items"][0]["title"],"Original C");
        assert_eq!(result(dispatch(&mut reader,None,&mut cursor,catalogue(2),&stopped).unwrap()),second);
        let id=first["items"][0]["identity"]["id"].as_str().unwrap().to_owned();
        let details=result(dispatch(&mut reader,Some(&mut library),&mut cursor,RedoAction::Manga{id:id.clone()},&stopped).unwrap());
        let chapter=details["chapters"][0]["identity"]["id"].as_str().unwrap().to_owned();
        result(dispatch(&mut reader,Some(&mut library),&mut cursor,RedoAction::SetLibrary{id:id.clone(),in_library:true},&stopped).unwrap());
        let open=result(dispatch(&mut reader,Some(&mut library),&mut cursor,RedoAction::Chapter{id:chapter.clone()},&stopped).unwrap());
        let session=open["session"].as_str().unwrap().to_owned();
        assert!(matches!(dispatch(&mut reader,Some(&mut library),&mut cursor,RedoAction::Cover{id:id.clone()},&stopped).unwrap(),
            RedoResponse::Cover{image,id:owner} if owner==id && image.mime=="image/png" && !image.bytes.is_empty()));
        assert!(dispatch(&mut reader,None,&mut cursor,RedoAction::Page{id:chapter.clone(),session:"stale".into(),index:0},&stopped).is_err());
        let image=dispatch(&mut reader,None,&mut cursor,RedoAction::Page{id:chapter.clone(),session:session.clone(),index:0},&stopped).unwrap();
        assert!(matches!(image,RedoResponse::Image{image,index:0,..} if image.mime=="image/png" && !image.bytes.is_empty()));
        result(dispatch(&mut reader,Some(&mut library),&mut cursor,RedoAction::Progress{id:chapter.clone(),session:session.clone(),index:0,finished:true},&stopped).unwrap());
        let history=saved(&library,false);
        assert_eq!(history["items"][0]["identity"]["id"],id);
        assert_eq!(history["items"][0]["progress"]["finished"],true);
        assert!(!history.to_string().contains("locator"));
        assert_eq!(result(dispatch(&mut reader,None,&mut cursor,RedoAction::CloseChapter{id:chapter,session},&stopped).unwrap())["closed"],true);
        reader.shutdown(&stopped).unwrap();
        drop(library);
        assert_eq!(saved(&LibraryStore::open(&root.0).unwrap(),false),history);
    }
}
