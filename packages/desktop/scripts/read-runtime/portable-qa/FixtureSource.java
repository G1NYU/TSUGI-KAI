package org.tsugi.fixture;

import eu.kanade.tachiyomi.source.online.HttpSource;
import eu.kanade.tachiyomi.source.model.FilterList;
import eu.kanade.tachiyomi.source.model.MangasPage;
import eu.kanade.tachiyomi.source.model.SManga;
import eu.kanade.tachiyomi.source.model.SChapter;
import eu.kanade.tachiyomi.source.model.Page;
import java.util.List;
import okhttp3.Request;
import okhttp3.Response;
import rx.Observable;

/** Disposable same-session test extension for an original, local HTTPS site. */
public class FixtureSource extends HttpSource {
    @Override public long getId() { return 12345L; }
    @Override public String getName() { return "Tsugi Fixture"; }
    @Override public String getLang() { return "en"; }
    @Override public String getBaseUrl() { return "https://tsugi-reader-fixture.test"; }
    @Override public boolean getSupportsLatest() { return true; }
    @Override public FilterList getFilterList() { return new FilterList(List.of()); }

    private SManga title(String name, String url) {
        SManga m = SManga.Companion.create();
        m.setTitle(name);
        m.setAuthor("TSUGI synthetic QA");
        m.setUrl(url);
        return m;
    }
    private MangasPage titles(int page) {
        return new MangasPage(page == 1 ? List.of(
            title("Session fixture comic", "/session-comic"),
            title("Saved fixture comic", "/saved-comic")) : List.of(), false);
    }
    @Override public Observable<MangasPage> fetchPopularManga(int page) { return Observable.just(titles(page)); }
    @Override public Observable<MangasPage> fetchLatestUpdates(int page) { return Observable.just(titles(page)); }
    @Override public Observable<MangasPage> fetchSearchManga(int page, String term, FilterList filters) { return Observable.just(titles(page)); }
    @Override public Observable<SManga> fetchMangaDetails(SManga m) { return Observable.just(m); }

    @Override public Observable<List<SChapter>> fetchChapterList(SManga m) {
        boolean gated = m.getUrl().endsWith("/session-comic");
        if (gated) {
            Request request = new Request.Builder().url(getBaseUrl() + m.getUrl() + "/chapter-1").build();
            try (Response response = getClient().newCall(request).execute()) {
                if (!response.isSuccessful()) return Observable.error(new IllegalStateException("Start the local fixture session in WebView."));
            } catch (java.io.IOException error) {
                return Observable.error(error);
            }
        }
        SChapter c = SChapter.Companion.create();
        c.setUrl(m.getUrl() + "/chapter-1");
        c.setName(gated ? "Session fixture chapter" : "Saved fixture chapter");
        c.setChapter_number(1f);
        return Observable.just(List.of(c));
    }
    @Override public Observable<List<Page>> fetchPageList(SChapter c) {
        return Observable.just(List.of(new Page(0, "", getBaseUrl() + "/fixture-page.png", null)));
    }
}
