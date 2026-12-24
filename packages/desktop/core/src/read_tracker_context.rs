//! Local identity verification for the separate direct Reader tracker actor.
use super::*;

#[derive(PartialEq, Eq)]
pub(crate) struct TrackerLocalMatch {
    pub(crate) manga: [u8;32],
    pub(crate) local_title: String,
    pub(crate) remote_id: u32,
    pub(crate) remote_title: String,
}
pub(crate) struct TrackerCompletion {
    pub(crate) manga_id: i32,
    pub(crate) manga: [u8;32],
    pub(crate) chapter_id: i32,
    pub(crate) chapter: u32,
}
fn identity_bytes(raw: &str) -> Result<[u8;32], &'static str> {
    if raw.len()!=64 || !raw.bytes().all(|b|b.is_ascii_digit()||(b'a'..=b'f').contains(&b)) {
        return Err("Local manga identity could not be verified.");
    }
    let mut bytes=[0;32];
    for (i,b) in bytes.iter_mut().enumerate() { *b=u8::from_str_radix(&raw[i*2..i*2+2],16).map_err(|_|"Local manga identity could not be verified.")?; }
    Ok(bytes)
}
fn whole_chapter(value: &Value) -> Option<u32> {
    let number=value.as_f64()?;
    (number.is_finite()&&number>=1.0&&number<=1_000_000.0&&number.fract()==0.0).then_some(number as u32)
}
fn remote_id(value: &Value) -> Option<u32> {
    let id=if let Some(raw)=value.as_str() {
        let n=raw.parse::<u32>().ok()?;
        if n.to_string()!=raw { return None; } n
    } else { u32::try_from(value.as_u64()?).ok()? };
    (id>0&&id<=i32::MAX as u32).then_some(id)
}
impl ReadRuntime {
    pub(crate) fn tracker_local_match(&self,manga_id:i32,record_id:i32,tracker_id:i32)->Result<TrackerLocalMatch,&'static str> {
        const INVALID:&str="Local tracker match could not be verified.";
        if manga_id<=0||record_id<=0||!matches!(tracker_id,1|2) { return Err(INVALID); }
        let manga=self.client.document("query TsugiAutoTrackerManga($id: Int!) { manga(id: $id) { id sourceId url title inLibrary } }",
            "manga",json!({"id":manga_id}))?;
        if manga["id"]!=manga_id||manga["inLibrary"]!=true { return Err(INVALID); }
        let source=backup_long(&manga["sourceId"])?.to_string();
        let identity=identity_bytes(&backup_identity("tsugi-manga-v1",&source,backup_url(&manga["url"])?))?;
        let records=self.track_records(manga_id)?;
        let rows=records["nodes"].as_array().filter(|r|r.len()<=20&&records["totalCount"].as_u64()==Some(r.len() as u64)).ok_or(INVALID)?;
        let mut matching=rows.iter().filter(|r|r["id"]==record_id&&r["trackerId"]==tracker_id);
        let row=matching.next().ok_or(INVALID)?;
        if matching.next().is_some()||rows.iter().filter(|r|r["trackerId"]==tracker_id).count()!=1 { return Err(INVALID); }
        Ok(TrackerLocalMatch{manga:identity,local_title:backup_text(&manga["title"],500)?.into(),
            remote_id:remote_id(&row["remoteId"]).ok_or(INVALID)?,remote_title:backup_text(&row["title"],500)?.into()})
    }
    pub(crate) fn tracker_pending_chapter(&self,manga_id:i32,identity:[u8;32],chapter_id:i32,chapter:u32)->Result<bool,&'static str> {
        let cached=self.cached_manga(manga_id)?;
        let manga=&cached["manga"];
        if manga["id"]!=manga_id||manga["inLibrary"]!=true||identity_bytes(manga["readerIdentity"].as_str().unwrap_or_default())?!=identity {return Ok(false);}
        let mut rows=cached["chapters"].as_array().ok_or("Local chapters could not be verified.")?.iter().filter(|c|c["id"]==chapter_id);
        let Some(row)=rows.next()else{return Ok(false);};
        Ok(rows.next().is_none()&&row["mangaId"]==manga_id&&row["isRead"]==true&&whole_chapter(&row["chapterNumber"])==Some(chapter))
    }
    /// Only called after the existing exact session + final-page mutation
    /// succeeds. Native re-read proves the same cached chapter and manga;
    /// fractional/special chapter numbers are never guessed or rounded.
    pub(crate) fn tracker_completed_chapter(&self,pages:&ChapterPages,index:usize)->Result<Option<TrackerCompletion>,&'static str> {
        const INVALID:&str="Chapter saved, but automatic tracking could not verify the completed chapter.";
        if index>=pages.len()||index+1!=pages.len() { return Err(INVALID); }
        let cached=self.cached_manga(pages.manga_id)?;
        let manga=&cached["manga"];
        if manga["id"]!=pages.manga_id||manga["inLibrary"]!=true { return Err(INVALID); }
        let identity=identity_bytes(manga["readerIdentity"].as_str().ok_or(INVALID)?)?;
        let chapters=cached["chapters"].as_array().ok_or(INVALID)?;
        let mut rows=chapters.iter().filter(|c|c["id"]==pages.chapter_id);
        let row=rows.next().ok_or(INVALID)?;
        if rows.next().is_some()||row["mangaId"]!=pages.manga_id||row["isRead"]!=true||
            row["lastPageRead"].as_u64()!=Some(index as u64)||row["pageCount"].as_u64()!=Some(pages.len() as u64) { return Err(INVALID); }
        let Some(chapter)=whole_chapter(&row["chapterNumber"])else{return Ok(None);};
        Ok(Some(TrackerCompletion{manga_id:pages.manga_id,manga:identity,chapter_id:pages.chapter_id,chapter}))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_only_whole_positive_provider_chapter_and_exact_ids() {
        for value in [json!(null),json!(0),json!(-1),json!(1.5),json!("2"),json!(1000001)] { assert_eq!(whole_chapter(&value),None); }
        assert_eq!(whole_chapter(&json!(7.0)),Some(7));
        assert_eq!(remote_id(&json!("42")),Some(42));
        for value in [json!("042"),json!("+42"),json!(0),json!(2147483648u64),json!(1.5)] { assert_eq!(remote_id(&value),None); }
        assert!(identity_bytes(&"ab".repeat(32)).is_ok());assert!(identity_bytes(&"AB".repeat(32)).is_err());
    }
}
