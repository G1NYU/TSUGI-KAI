import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';
import { verifyRestoredRail } from './shared-sidebar-restored-browser.mjs';

/** Verify the desktop controls on all four actual routes, not a component mock. */
export async function verifySharedSidebarCorrectionsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for (const [width,height,reducedMotion] of [[2048,1124,'no-preference'],[2560,1440,'no-preference'],[440,844,'no-preference'],[440,844,'reduce'],[390,844,'no-preference'],[390,844,'reduce']]) {
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion});
    page.setDefaultTimeout(15000);
    try {
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'+`
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"welcome"');
        localStorage.setItem('tsugi.vault.intro','seen');
        localStorage.setItem('tsugi.landscape.local-only','true');
        window.__readerFixture.installed=true;
        window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
      `});
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const screen=key=>page.locator(`[data-page="${key}"]:visible`);
      const railFor=key=>screen(key).locator('[data-ui="tsugi-desktop-rail"]:visible').first();
      const navigate=async (rail,name)=>rail.getByRole('navigation',{name:'Media sections'}).getByRole('button',{name,exact:true}).click();
      const screenshot=async (key,state)=>{
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`sidebar-${key}-${state}-${width}-${reducedMotion}.png`),animations:'disabled'});
      };
      await screen('desktop-landing').getByRole('button',{name:'Music',exact:true}).first().click();
      let dockInset, expandedGrid, expandedSearch;
      const railSurfaces=new Map();
      for(const [key,dest] of [['music','Read'],['read','Vault'],['vault','Movies & TV'],['direct-watch',null]]) {
        const rail=railFor(key);
        if(key==='direct-watch') {
          const profiles=screen(key).locator('[data-ui="watch-profile-picker"]');
          await profiles.getByRole('button',{name:/Default/}).click();
          const hub=screen(key).locator('[data-ui="watch-hub-picker"]');
          await hub.locator('[data-watch-destination="standalone"]').click();
          await hub.getByRole('button',{name:'Continue',exact:true}).click();
        }
        const toggle=rail.locator('[data-ui="tsugi-rail-toggle"]');
        await toggle.waitFor();
        await toggle.scrollIntoViewIfNeeded();
        assert.equal(await toggle.getAttribute('aria-expanded'),'false',key+' defaults to a collapsed rail');
        // aria-expanded changes immediately; the rail can still be resizing.
        const settleRailWidth=()=>rail.evaluate(async node=>{
          const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
          do {
            await frame();
            node.getBoundingClientRect(); // Flush style before looking up CSS transitions.
            const ancestors=[]; for(let cursor=node;cursor;cursor=cursor.parentElement) ancestors.push(cursor);
            const widthTransitions=ancestors.flatMap(el=>el.getAnimations()).filter(animation=>
              animation.transitionProperty==='width'&&(animation.pending||animation.playState==='running'));
            if(!widthTransitions.length) return;
            await Promise.allSettled(widthTransitions.map(animation=>animation.finished));
          } while(node.isConnected);
        });
        const verifyRailSurface=async()=>{
          const paint=await rail.evaluate(node=>{
            const probe=document.createElement('span');
            probe.style.cssText='position:absolute;visibility:hidden;background:var(--tsugi-rail-panel)';
            node.append(probe);
            const expected=getComputedStyle(probe).backgroundColor;
            probe.remove();
            return {actual:getComputedStyle(node).backgroundColor,expected};
          });
          assert.equal(paint.actual,paint.expected,key+' rail uses the shared theme surface');
          return paint.actual;
        };
        // Exercise every actual palette in each hub without changing sidebar geometry.
        if(width===2048){
          const themes=['sumi','mocha','matte','aio-dark','nightfall','carbon','redwood','mulberry','moss','deep-tide','blue-hour','dune'];
          for(const theme of themes){
            await page.evaluate(theme=>{
              localStorage.setItem('aiokai-desktop-player-theme-v1',JSON.stringify(theme));
              window.dispatchEvent(new CustomEvent('tsugi-theme-change',{detail:theme}));
            },theme);
            await page.locator(':root[data-tsugi-theme="'+theme+'"]').waitFor({state:'attached'});
            const surface=await verifyRailSurface();
            if(railSurfaces.has(theme))assert.equal(surface,railSurfaces.get(theme),key+' matches the other hubs in '+theme);
            else railSurfaces.set(theme,surface);
            console.log('Rail theme surface',key,theme,surface);
          }
          await page.evaluate(()=>{
            localStorage.setItem('aiokai-desktop-player-theme-v1',JSON.stringify('sumi'));
            window.dispatchEvent(new CustomEvent('tsugi-theme-change',{detail:'sumi'}));
          });
          await page.locator(':root[data-tsugi-theme="sumi"]').waitFor({state:'attached'});
        }
        const verifySoftTouch=async()=>{
          const dock=rail.locator('.tsugi-rail-media');
          await dock.locator('.tsugi-selection-glide[data-ready]:not([hidden])').waitFor();
          await page.waitForFunction(node=>{
            const button=node.querySelector('button[aria-current=page]').getBoundingClientRect();
            const marker=node.querySelector('.tsugi-selection-glide');
            const tile=marker.getBoundingClientRect();
            return !marker.getAnimations().length&&[tile.left-button.left,tile.top-button.top,button.right-tile.right,button.bottom-tile.bottom].every(inset=>Math.abs(inset-1)<=.05);
          },await dock.elementHandle());
          await dock.locator('button[aria-current=page]').hover();
          const paint=await dock.evaluate(node=>{
            const track=getComputedStyle(node),mark=node.querySelector('.tsugi-selection-glide');
            const selection=getComputedStyle(mark);
            const buttons=[...node.querySelectorAll('button')],active=buttons.find(button=>button.getAttribute('aria-current')==='page');
            const box=active.getBoundingClientRect(),icon=active.querySelector('svg').getBoundingClientRect();
            const tile=mark.getBoundingClientRect(),outer=node.getBoundingClientRect();
            const expanded=node.closest('.tsugi-desktop-rail').dataset.expanded==='true';
            const reference=document.createElement('span');
            reference.style.cssText='position:absolute;visibility:hidden;color:color-mix(in srgb,var(--tsugi-accent) 70%,var(--tsugi-ink))';node.append(reference);
            const accent=getComputedStyle(reference).color;reference.remove();
            return {
              expanded,trackRadius:track.borderRadius,trackDepth:track.boxShadow,
              trackInset:expanded?Math.min(tile.top-outer.top,outer.bottom-tile.bottom):Math.min(tile.left-outer.left,outer.right-tile.right),
              iconColor:getComputedStyle(active.querySelector('svg')).color,accent,
              litIcons:buttons.filter(button=>getComputedStyle(button.querySelector('svg')).filter!=='none').length,
              markerRadius:selection.borderRadius,markerDepth:selection.boxShadow,markerPaint:selection.backgroundImage,
              insets:[tile.left-box.left,tile.top-box.top,box.right-tile.right,box.bottom-tile.bottom],
              selectedCount:buttons.filter(button=>button.getAttribute('aria-current')==='page').length,
              litDots:buttons.filter(button=>getComputedStyle(button,'::after').content!== 'none').length,
              iconCentered:Math.abs(icon.top+icon.height/2-tile.top-tile.height/2)<=.05 && Math.abs(icon.left+icon.width/2-tile.left-tile.width/2)<=.05,
              iconInsets:[icon.left-tile.left,tile.right-icon.right,icon.top-tile.top,tile.bottom-icon.bottom],
              hitTargets:buttons.every(button=>{const target=button.getBoundingClientRect();return button.contains(document.elementFromPoint(target.left+target.width/2,target.top+target.height/2));}),
            };
          });
          assert.equal(paint.trackRadius,paint.expanded?'18px':'16px',key+': Soft Touch rounded track');
          assert.ok(Math.abs(parseFloat(paint.trackRadius)-paint.trackInset-parseFloat(paint.markerRadius))<=1,key+': concentric selection corners '+JSON.stringify(paint));
          assert.equal(paint.iconColor,paint.accent,key+': current icon lights up with the theme accent');
          console.log('Soft Touch geometry', key, width, paint.expanded?'expanded':'collapsed',JSON.stringify({trackRadius:paint.trackRadius,trackInset:paint.trackInset,markerRadius:paint.markerRadius,accent:paint.accent,iconInsets:paint.iconInsets}));
          assert.ok(paint.trackDepth.includes('inset')&&paint.markerDepth==='none'&&paint.markerPaint==='none',key+': recessed track and flat selection');
          assert.equal(paint.markerRadius,'11px',key+': rounded flat marker');
          assert.ok(paint.insets.every(inset=>Math.abs(inset-1)<=.05),key+': selection plate stays aligned '+JSON.stringify(paint));
          assert.deepEqual([paint.selectedCount,paint.litDots,paint.litIcons],[1,0,1],key+': only the current icon is illuminated, without a separate status dot');
          assert.ok(paint.iconCentered&&paint.hitTargets,key+': icon centered and targets remain clickable '+JSON.stringify(paint));
          await page.mouse.move(width-2,height-2);
        };
        const metrics=()=>rail.evaluate(node=>{
          const box=node.getBoundingClientRect(), css=getComputedStyle(node);
          const topbar=node.parentElement.querySelector('.tsugi-workspace-titlebar');
          const paint=topbar?.getClientRects().length?getComputedStyle(topbar,'::before'):null;
          const center=el=>{const r=el.getBoundingClientRect();return r.left+r.width/2;};
          const footer=node.querySelector('[data-ui=tsugi-shared-rail-footer]');
          const toggle=footer.querySelector('[data-ui=tsugi-rail-toggle]');
          const toggleIcon=toggle.querySelector('svg');
          const settingsIcon=footer.querySelector('svg[data-settings-scope=app]');
          const size=icon=>{const box=icon.getBoundingClientRect();return [box.width,box.height];};
          const dock=node.querySelector('.tsugi-rail-media');
          const mark=node.querySelector('.tsugi-brand-wordmark');
          const context=node.querySelector('.tsugi-rail-context');
          return {
            edge:[css.borderRightWidth,css.borderLeftWidth,css.boxShadow],
            capAligned:!paint||(Math.abs(parseFloat(paint.left)-box.right)<=1&&getComputedStyle(topbar).boxShadow==='none'),
            width:node.offsetWidth,dockInset:innerHeight-dock.getBoundingClientRect().bottom,
            toggleWidth:toggle.offsetWidth,toggleHeight:toggle.offsetHeight,
            toggleIcon:size(toggleIcon),settingsIcon:size(settingsIcon),toggleGlyph:toggleIcon.dataset.tsugiIcon,iconOpacity:Number(getComputedStyle(toggleIcon).opacity),
            footerAligned:Math.abs(center(footer.querySelector('[data-settings-scope=app]'))-center(toggle.querySelector('svg')))<=1,
            centers:[center(node),center(footer),center(footer.querySelector('[data-settings-scope=app]')),center(toggle.querySelector('svg'))],
            footerCss:[...footer.children].map(n=>{const s=getComputedStyle(n);return [n.className,s.display,s.justifyContent,s.position,n.offsetWidth,s.paddingInline];}),
            last:footer.lastElementChild===toggle,markAligned:Math.abs(center(mark)-center(node))<=1,
            labelAligned:Math.abs(center(context)-center(node))<=1,hasPictorial:!!node.querySelector('[data-ui=tsugi-pictorial-mark]'),
          };
        });
        await settleRailWidth();
        // A wide bundled hero uses a decoded art variant, not a live blur.
        // Keep the exact same recording of the source through both rail states.
        const heroArt=['read','vault'].includes(key)?screen(key).locator('img.tsugi-design-illustration').first():null;
        let artworkSource;
        if(heroArt){
          await heroArt.evaluate(image=>image.decode());
          await page.waitForFunction(({key,wide})=>{
            const image=document.querySelector(`[data-page="${key}"] img.tsugi-design-illustration`);
            return image?.complete&&image.naturalWidth>0&&(image.currentSrc.includes('-soft.webp'))===wide&&(getComputedStyle(image).filter==='none')===wide;
          },{key,wide:width>=1800});
          artworkSource=await heroArt.evaluate(image=>image.currentSrc);
        }
        const compact=await metrics();
        await verifyRailSurface();
        await verifySoftTouch();
        assert.deepEqual(compact.edge,['0px','0px','none'],key+' does not draw either edge');
        assert.equal(compact.capAligned,true,key+' does not cap the rail');
        if(key==='read') {
          const png=await page.screenshot({clip:{x:4,y:12,width:1,height:30}});
          const colours=await page.evaluate(async data=>{
            const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
            const canvas=document.createElement('canvas');canvas.width=1;canvas.height=30;
            const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
            return [0,27].map(y=>Array.from(ctx.getImageData(0,y,1,1).data));
          },png.toString('base64'));
          assert.deepEqual(colours[0],colours[1],'the painted Reader sidebar colour is continuous across the former 36px cap');
        }
        assert.ok(compact.markAligned&&compact.footerAligned&&compact.last&&!compact.hasPictorial,JSON.stringify({key,width,compact}));
        assert.deepEqual([compact.width,compact.toggleWidth,compact.toggleHeight],[width<=760?58:72,32,32],key+' keeps its collapsed dimensions at '+width+'px');
        assert.deepEqual(compact.toggleIcon,compact.settingsIcon,key+' toggle glyph matches Settings');
        assert.equal(compact.toggleGlyph,'Menu',key+' simple hamburger in collapsed rail');
        assert.ok(compact.iconOpacity>=.8&&compact.iconOpacity<1,key+' idle toggle is slightly muted');
        if(dockInset===undefined)dockInset=compact.dockInset;
        else assert.ok(Math.abs(compact.dockInset-dockInset)<=1,JSON.stringify({key,width,dockInset,compact}));
        if(key==='read') {
          const browse=rail.getByRole('button',{name:'Browse',exact:true});
          await browse.focus();
          await browse.scrollIntoViewIfNeeded();
          assert.ok(await browse.evaluate(button=>{
            const box=button.getBoundingClientRect(),scroll=button.closest('.tsugi-rail-workspace').getBoundingClientRect();
            return box.top>=scroll.top-1&&box.bottom<=scroll.bottom+1&&button.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2));
          }),'the last Reader route scrolls fully into view and is not covered by the utility rows');
        }
        await screenshot(key,'collapsed');
        if(screenshotDir&&key==='direct-watch'){
          await rail.locator('.tsugi-rail-bottom').screenshot({path:join(screenshotDir,'sidebar-icons-'+width+'.png'),animations:'disabled'});
        }
        await toggle.focus();
        // Read actual CSS transition interpolation at fixed timeline positions.
        // This is deterministic even when CI is too busy to sample every frame.
        const sampleRailMotion=async()=>{
          await rail.evaluate(node=>{node.__railMotionSample=new Promise(resolve=>{
          const observer=new MutationObserver(()=>{
            observer.disconnect();
            node.getBoundingClientRect();
            const ancestors=[]; for(let cursor=node;cursor;cursor=cursor.parentElement) ancestors.push(cursor);
            const motion=node.getAnimations().find(animation=>animation.transitionProperty==='width');
            const scope=ancestors.find(el=>el.matches('.tsugi-music-root,.tsugi-read-workspace,.tsugi-vault-root,.tsugi-video-shell,.tsugi-direct-watch'));
            const peers=scope?.getAnimations({subtree:true}).filter(animation=>
              animation instanceof CSSTransition && Number(animation.effect.getTiming().duration)===300 &&
              ['width','padding-inline-start','padding-left','grid-template-columns','left','inline-size','margin-inline-start','inset-inline-start','max-width'].includes(animation.transitionProperty))??[];
            const metrics=()=>{
              const box=node.getBoundingClientRect();
              const topbar=node.parentElement.querySelector('.tsugi-workspace-titlebar');
              const cap=topbar?.getClientRects().length?parseFloat(getComputedStyle(topbar,'::before').left):box.right;
              const glyphs=[...node.querySelectorAll('.tsugi-rail-media button svg')].map(icon=>icon.getBoundingClientRect().toJSON());
              const separate=glyphs.every((a,i)=>glyphs.slice(i+1).every(b=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1));
              const contained=glyphs.every(glyph=>glyph.left>=box.left-1&&glyph.right<=box.right+1);
              const track=scope?.matches('.tsugi-read-workspace')?scope:scope?.querySelector('.tsugi-watch-hub[data-watch-layout="rail"]');
              const contentOffset=track?parseFloat(getComputedStyle(track).gridTemplateColumns):scope?parseFloat(getComputedStyle(scope).paddingInlineStart):box.width;
              return [box.width,cap,separate,contained,contentOffset-box.width];
            };
            if(!motion){resolve({frames:[metrics()]});return;}
            const duration=Number(motion.effect.getTiming().duration);
            const running=[...new Set([motion,...peers])].map(animation=>({animation,time:animation.currentTime}));
            for(const {animation} of running)animation.pause();
            const frames=Array.from({length:11},(_,i)=>{for(const {animation} of running)animation.currentTime=duration*i/10;return metrics();});
            for(const {animation,time} of running){animation.currentTime=time;animation.play();}
            resolve({frames,duration});
          });
          observer.observe(node,{attributes:true,attributeFilter:['data-rail-open']});
          });});
          return ()=>rail.evaluate(node=>node.__railMotionSample);
        };
        const opening=await sampleRailMotion();
        await page.keyboard.press('Enter');
        assert.equal(await toggle.getAttribute('aria-expanded'),'true');
        await page.waitForFunction(key=>[...document.querySelectorAll(`[data-page="${key}"] [data-ui=tsugi-desktop-rail]`)].some(node=>node.getBoundingClientRect().width>Math.min(220,innerWidth*.52-2)),key);
        await settleRailWidth();
        const expanded=await metrics();
        await verifyRailSurface();
        assert.ok(Math.abs(expanded.width-(width<=760?Math.min(221,width*.52):width<=1300?232:270))<=1,key+' keeps the shared expanded rail width');
        const grid=await rail.evaluate(node=>{
          const workspace=node.querySelector('.tsugi-rail-workspace');
          workspace.scrollTop=0;
          const primary=workspace.querySelector('[data-rail-primary=search],.kura-rail-add');
          const heading=workspace.querySelector('.tsugi-rail-label');
          const rows=[...heading.parentElement.children].filter(el=>el.matches('button:not([data-rail-primary])')).slice(0,2);
          const rect=el=>el.getBoundingClientRect();
          const control=rect(primary), label=rect(heading), first=rect(rows[0]),second=rect(rows[1]);
          const icon=rect(rows[0].querySelector('svg')),text=rect(rows[0].querySelector('span'));
          return {primaryX:control.left,primaryY:control.top,primaryW:control.width,primaryH:control.height,
            headingY:label.top,firstX:first.left,firstY:first.top+first.height/2,secondY:second.top+second.height/2,
            rowH:first.height,secondH:second.height,iconX:icon.left,iconW:icon.width,textX:text.left,
            stroke:parseFloat(getComputedStyle(rows[0].querySelector('svg')).strokeWidth)};
        });
        console.log('Rail expanded grid',key,width,JSON.stringify(grid));
        assert.equal(grid.primaryH,48,key+' standard primary height');
        assert.equal(grid.rowH,44,key+' standard navigation row height');
        assert.equal(grid.secondH,44,key+' standard second row height');
        assert.ok(Math.abs(grid.secondY-grid.firstY-50)<=1,key+' consistent row pitch');
        assert.equal(grid.iconW,23,key+' approved optical icon size');
        assert.ok(Math.abs(grid.stroke-2.05)<.01,key+' approved outline weight');
        if(key!=='vault') {
          const search=rail.locator('[data-rail-primary="search"]').first();
          await page.mouse.move(width-2,height-2);
          const paint=await search.evaluate(button=>{
            const style=getComputedStyle(button),glyph=getComputedStyle(button.querySelector('svg')),label=getComputedStyle(button.querySelector('span'));
            const bounds=button.getBoundingClientRect(),icon=button.querySelector('svg').getBoundingClientRect(),text=button.querySelector('span').getBoundingClientRect();
            const background=getComputedStyle(button.closest('.tsugi-desktop-rail')).backgroundColor;
            return {fill:style.backgroundColor,railFill:background,radius:style.borderRadius,border:style.borderWidth,
              labelSize:label.fontSize,labelWeight:label.fontWeight,labelColor:label.color,iconColor:glyph.color,
              iconWidth:icon.width,iconX:icon.x-bounds.x,labelX:text.x-bounds.x};
          });
          console.log('Search tile',key,width,JSON.stringify(paint));
          assert.notEqual(paint.fill,paint.railFill,key+' search tile must be distinguishable from its rail');
          const {railFill,...shared}=paint;
          if(expandedSearch) assert.deepEqual(shared,expandedSearch,key+' matches shared search appearance');
          else expandedSearch=shared;
          await search.hover();
          await page.waitForFunction(({button,fill})=>getComputedStyle(button).backgroundColor!==fill,{button:await search.elementHandle(),fill:paint.fill});
          await page.mouse.move(width-2,height-2);
        }
        if(!expandedGrid)expandedGrid=grid;
        else for(const field of Object.keys(expandedGrid)){
          assert.ok(Math.abs(grid[field]-expandedGrid[field])<=1,key+' '+field+' must align with the same shared grid: '+JSON.stringify({expected:expandedGrid,actual:grid}));
        }

        if(key==='read'&&width<=760) {
          const geometry=await screen(key).locator('.tsugi-landscape-spotlight[data-read-hero]').evaluate(hero=>{
            const button=hero.querySelector('.tsugi-spotlight-copy > button').getBoundingClientRect();
            const credit=hero.querySelector('.tsugi-landscape-credit').getBoundingClientRect();
            return {buttonBottom:button.bottom,creditTop:credit.top,creditRight:credit.right,heroRight:hero.getBoundingClientRect().right};
          });
          assert.ok(geometry.creditTop>=geometry.buttonBottom+8&&geometry.creditRight<=geometry.heroRight+1,
            'compact Reader artwork credit clears primary action: '+JSON.stringify(geometry));
        }
        if(heroArt)assert.equal(await heroArt.evaluate(image=>image.currentSrc),artworkSource,key+' open does not replace hero artwork');
        await verifySoftTouch();
        const {frames:openingFrames,duration:openingDuration}=await opening();
        const intermediate=openingFrames.filter(([frame])=>frame>compact.width+3&&frame<expanded.width-3);
        assert.ok(reducedMotion==='reduce'?intermediate.length===0:intermediate.length>=2,JSON.stringify({key,width,reducedMotion,openingFrames}));
        assert.ok(openingFrames.every(([rail,cap])=>Math.abs(cap-rail)<=1),key+' titlebar stays flush throughout the width transition');
        assert.ok(openingFrames.every(frame=>Math.abs(frame[4]-openingFrames[0][4])<=1),key+' workspace stays aligned with the sidebar while opening '+JSON.stringify(openingFrames));
        assert.ok(openingFrames.every(([, ,separate,contained])=>separate&&contained),key+' dock icons stay separated and contained throughout opening '+JSON.stringify(openingFrames));
        if(reducedMotion!=='reduce')assert.ok(Math.abs(openingDuration-300)<=1,'300ms sidebar width transition');
        assert.equal(await toggle.evaluate(node=>document.activeElement===node),true,key+' maintains keyboard focus during the transition');
        console.log('Rail opening',key,width,reducedMotion,JSON.stringify(openingFrames.map(([w])=>Math.round(w))));
        assert.deepEqual(expanded.edge,['0px','0px','none'],key+' expanded rail does not draw either edge');
        assert.equal(expanded.capAligned,true,key+' expanded rail reaches the top');
        assert.deepEqual(expanded.toggleIcon,expanded.settingsIcon,key+' expanded toggle glyph matches Settings');
        assert.equal(expanded.toggleGlyph,'Menu',key+' same hamburger in expanded rail');
        assert.equal(expanded.iconOpacity,1,key+' keyboard-focused toggle is fully visible');
        if(key==='vault') {
          const pending=rail.getByRole('button',{name:'Pending & failed',exact:true});
          assert.ok(await pending.evaluate(button=>{
            const label=button.querySelector('span');
            return label.scrollWidth<=label.clientWidth+1&&label.scrollHeight<=label.clientHeight+1;
          }),'the pending/failed label fits without ellipsis while retaining its count');
          if(width===390) {
            const labels=await screen(key).locator('.kura-add-controls button > span:first-of-type').evaluateAll(nodes=>nodes.map(el=>{
              const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,{
                acceptNode:node=>node.textContent.trim()&&getComputedStyle(node.parentElement).visibility==='visible'
                  ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
              });
              const text=walker.nextNode();
              if(!text)return null;
              const bounds=el.getBoundingClientRect();
              const fits=[...text.textContent.matchAll(/\S+/g)].every(word=>{
                const range=document.createRange();
                range.setStart(text,word.index); range.setEnd(text,word.index+word[0].length);
                const [rect,wrapped]=range.getClientRects();
                return rect&&!wrapped&&rect.left>=bounds.left-1&&rect.right<=bounds.right+1;
              });
              return {label:text.textContent,fits};
            }));
            assert.equal(labels.filter(label=>label?.fits).length,3,'with the compact rail expanded, Vault labels remain intact: '+JSON.stringify(labels));
          }
        }
        assert.ok(expanded.markAligned&&expanded.labelAligned&&!expanded.hasPictorial&&expanded.last,JSON.stringify({key,width,expanded}));
        if(key==='music'&&width<=760) assert.ok(await rail.getByRole('button',{name:'Discover',exact:true}).evaluate(button=>parseFloat(getComputedStyle(button).fontSize)>=11),'expanded compact Music exposes legible navigation labels');
        await screenshot(key,'expanded');
        const closing=await sampleRailMotion();
        await toggle.press('Enter');
        assert.equal(await toggle.getAttribute('aria-expanded'),'false');
        await page.waitForFunction(key=>[...document.querySelectorAll(`[data-page="${key}"] [data-ui=tsugi-desktop-rail]`)].some(node=>Math.abs(node.getBoundingClientRect().width-(innerWidth<=760?58:72))<=1),key);
        if(heroArt)assert.equal(await heroArt.evaluate(image=>image.currentSrc),artworkSource,key+' collapse does not replace hero artwork');
        const {frames:closingFrames,duration:closingDuration}=await closing();
        if(reducedMotion!=='reduce')assert.ok(Math.abs(closingDuration-300)<=1,'300ms sidebar width transition');
        const intermediateClosing=closingFrames.filter(([frame])=>frame>compact.width+3&&frame<expanded.width-3);
        assert.ok(reducedMotion==='reduce'?intermediateClosing.length===0:intermediateClosing.length>=2,JSON.stringify({key,width,reducedMotion,closingFrames}));
        assert.ok(closingFrames.every(([rail,cap])=>Math.abs(cap-rail)<=1),key+' titlebar stays flush when collapsed');
        assert.ok(closingFrames.every(frame=>Math.abs(frame[4]-closingFrames[0][4])<=1),key+' workspace stays aligned with the sidebar while closing '+JSON.stringify(closingFrames));
        assert.ok(closingFrames.every(([, ,separate,contained])=>separate&&contained),key+' dock icons stay separated and contained throughout closing '+JSON.stringify(closingFrames));
        console.log('Rail closing',key,width,reducedMotion,JSON.stringify(closingFrames.map(([w])=>Math.round(w))));
        if(dest)await navigate(rail,dest);
        else {
          assert.equal(await screen(key).locator('.tsugi-watch-home-topbar .tsugi-watch-header-brand').count(),0);
          assert.equal(await rail.locator('[data-settings-scope=workspace]').getAttribute('data-tsugi-icon'),'SlidersHorizontal');
          assert.equal(await rail.locator('[data-settings-scope=app]').getAttribute('data-tsugi-icon'),'Settings');
          assert.equal(await rail.locator('[data-rail-glyph=home]').getAttribute('data-tsugi-icon'),'WelcomeMat');
          assert.equal(await rail.locator('.tsugi-rail-media [data-name=music] svg').getAttribute('data-tsugi-icon'),'MusicNotes');
          await toggle.press('Enter');
          assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-sidebar-v1')),'expanded','Watch updates the shared desktop preference');
          await settleRailWidth();
          const sharedWidth=(await metrics()).width;
          let source=rail;
          for(const [destination,surface] of [['Music','music'],['Read','read'],['Vault','vault'],['Movies & TV','direct-watch']]){
            await navigate(source,destination);
            const arrived=railFor(surface);
            await arrived.waitFor();
            const visibleWidth=await arrived.evaluate(node=>node.getBoundingClientRect().width);
            assert.ok(Math.abs(visibleWidth-sharedWidth)<=1,surface+' has the same width on arrival, not just after settling: '+visibleWidth+' vs '+sharedWidth);
            assert.equal(await arrived.locator('[data-ui="tsugi-rail-toggle"]').getAttribute('aria-expanded'),'true');
            assert.ok(await arrived.locator('.tsugi-brand-wordmark').isVisible(),'original wordmark retained');
            source=arrived;
          }
        }
      }
      console.log(`PASS: all four production sidebars at ${width}px, ${reducedMotion}: default, keyboard toggle, artwork/label and footer alignment, same media dock baseline, distinct settings and navigation glyphs.`);
    } finally {await page.close();}
  }
  await verifyRestoredRail({browser,origin,installDesktopFixture,screenshotDir});
}
