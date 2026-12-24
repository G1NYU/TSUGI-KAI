import { SelectionGlide } from '@/components/shell/selection-glide';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Select } from '@aiostreams/ui/select';
import { Switch } from '@aiostreams/ui/switch';
import { subtitleTypes, type SubtitleType } from '@/lib/subtitles/tracks';
import { subtitleLanguages, usePlaybackPrefs, type SubtitleMode } from '@/lib/jellyfin/user-config';
import { settings, useSetting } from '@/lib/settings';
import { SubtitleAppearance } from '@/features/player/subtitle-appearance';
import { orderedSubtitleSources, readSubtitleSourcePolicy, writeSubtitleSourcePolicy, type SubtitleSource } from '@/lib/subtitles/studio';
import { SettingsCard, SettingsSearch, LocalWatchSettings } from './_components/settings-card';
import { languageOptions, LanguageList } from './_components/common';

export const WatchSubtitleScope=React.createContext<{profileId:number;sources:SubtitleSource[]}|undefined>(undefined);
const subtitleModes = (): {
  value: SubtitleMode;
  label: string;
  help: string;
}[] => [
  {
    value: 'Default',
    label: t`Default`,
    help: t`Subtitles the version marks as default or forced, in your language when it has them.`,
  },
  {
    value: 'Always',
    label: t`Always`,
    help: t`Always shows subtitles, in your language when the version has them.`,
  },
  {
    value: 'Smart',
    label: t`When the audio is not in my language`,
    help: t`Shows subtitles in your language unless the audio already is.`,
  },
  {
    value: 'OnlyForced',
    label: t`Only forced`,
    help: t`Only subtitles for foreign-language parts.`,
  },
  { value: 'None', label: t`Off`, help: t`Starts without subtitles.` },
];

const subtitleTypeOptions = (): { value: SubtitleType; label: string }[] => [
  { value: 'normal', label: t`Full` },
  { value: 'sdh', label: t`SDH, with sounds described` },
  { value: 'forced', label: t`Forced, for foreign parts only` },
  { value: 'signs', label: t`Signs and songs` },
];


function Behavior(){
  const {prefs,update,locked}=usePlaybackPrefs();
  const localWatch=React.useContext(LocalWatchSettings);
  const mode:SubtitleMode=prefs.SubtitleMode??'Default';
  const subtitleLists=Array.isArray(prefs.SubtitleLanguages);
  const modes=subtitleModes();
  const [prefer,setPrefer]=useSetting(settings.subtitle.preferBestSync);
  const [automatic,setAutomatic]=useSetting(settings.subtitle.autoSelectVerified);
  return <div className="space-y-5">
      <SettingsCard
        name="language"
        title={localWatch?t({id:"Default subtitles",message:"Default subtitles"}):t`Language`}
        holds="server"
        locked={locked}
      >
        <fieldset disabled={locked} className="contents">
          <LanguageList
            label={t`Subtitle languages`}
            help={localWatch?t({id:"Applies to Watch playback across the app. Languages are tried in this order.",message:"Applies to Watch playback across the app. Languages are tried in this order."}):t`Tried in order for the subtitles the setting below shows.`}
            options={languageOptions()}
            value={subtitleLanguages(prefs)}
            max={subtitleLists ? undefined : 1}
            onChange={(next) =>
              update({
                ...(subtitleLists && { SubtitleLanguages: next }),
                SubtitleLanguagePreference: next[0] ?? '',
                ...(localWatch && next.length && mode === 'Default' ? { SubtitleMode: 'Always' as const } : {}),
              })
            }
          />
          <Select
            label={t`Subtitles`}
            help={modes.find((m) => m.value === mode)?.help}
            options={modes.map(({ value, label }) => ({ value, label }))}
            value={mode}
            onValueChange={(v) => update({ SubtitleMode: v as SubtitleMode })}
          />
          {(localWatch || Array.isArray(prefs.SubtitleTypes)) && (
            <LanguageList
              label={t`Subtitle types`}
              help={t`When a version has more than one subtitle in your language, the first of these it has shows. Commentary comes last.`}
              options={subtitleTypeOptions()}
              value={subtitleTypes(prefs)}
              fixed
              onChange={(next) => update({ SubtitleTypes: next })}
            />
          )}
          {typeof prefs.ListPreferredSubtitlesOnly === 'boolean' && (
            <Switch
              side="right"
              label={t`List only my languages`}
              help={t`The player's subtitle menu lists subtitles in your languages, ones without a language and the one on. The rest wait under More languages.`}
              value={prefs.ListPreferredSubtitlesOnly}
              onValueChange={(v) => update({ ListPreferredSubtitlesOnly: v })}
            />
          )}
          <Switch
            side="right"
            label={t`Remember picks per show`}
            help={t`Subtitles you pick or turn off while watching a show stay that way for its other episodes. Picking what the settings above would show forgets it.`}
            value={prefs.RememberSubtitleSelections !== false}
            onValueChange={(v) => update({ RememberSubtitleSelections: v })}
          />
        </fieldset>
      </SettingsCard>

    {localWatch&&<SettingsCard name="subtitle-matching" title={t`Timing matching`} holds="profile" plain>
      <Switch side="right" label={t`Prefer best timing match`} help={t`Rank subtitles by measured timing overlap when comparison data is available.`} value={prefer} onValueChange={setPrefer}/>
      <Switch side="right" label={t`Automatically select a high-confidence match`} help={t`After an explicit comparison, select only a supported subtitle with at least 85% overlap and no significant offset or speed mismatch.`} value={automatic} onValueChange={setAutomatic}/>
    </SettingsCard>}
  </div>;
}
function Sources({scope}:{scope:NonNullable<React.ContextType<typeof WatchSubtitleScope>>}){
  const [policy,setPolicy]=React.useState(()=>readSubtitleSourcePolicy(scope.profileId));
  const sources=orderedSubtitleSources(scope.sources,policy,true);
  function update(next:typeof policy){writeSubtitleSourcePolicy(scope.profileId,next);setPolicy(next);}
  function move(index:number,delta:number){
    const order=sources.map(s=>s.sourceId);
    const other=index+delta;if(other<0||other>=order.length)return;
    [order[index],order[other]]=[order[other],order[index]];
    update({...policy,order});
  }
  return <SettingsCard name="subtitle-sources" title={t`Subtitle sources`} description={t`Choose which installed providers to query and in which order. Disabling subtitles here does not disable a provider's video streams.`} holds="profile" plain>
    {sources.length===0&&<p><Trans>No subtitle providers are installed for this profile.</Trans></p>}
    {sources.map((s,i)=>{const sourceName=s.name;return <div className="tsugi-subtitle-source-row" key={s.sourceId}>
      <span>{s.name}</span>
      <button type="button" aria-label={t`Move ${sourceName} up`} disabled={i===0} onClick={()=>move(i,-1)}>↑</button>
      <button type="button" aria-label={t`Move ${sourceName} down`} disabled={i===sources.length-1} onClick={()=>move(i,1)}>↓</button>
      <Switch label={t`Enabled`} value={!policy.disabled.includes(s.sourceId)} onValueChange={enabled=>update({...policy,disabled:enabled?policy.disabled.filter(id=>id!==s.sourceId):[...policy.disabled,s.sourceId]})}/>
    </div>;})}
  </SettingsCard>;
}
export function SubtitlesSection(){
  const scope=React.useContext(WatchSubtitleScope);
  const words=React.useContext(SettingsSearch);
  const localWatch=React.useContext(LocalWatchSettings);
  const [tab,setTab]=React.useState<'appearance'|'behavior'|'sources'>(localWatch?'behavior':'appearance');
  const tabs=[{id:'appearance' as const,label:t`Appearance`},{id:'behavior' as const,label:t`Behavior`},...(scope?[{id:'sources' as const,label:t`Sources`}]:[])];
  return <div data-ui="subtitle-studio">
    {!words.length&&<div className="tsugi-subtitle-tabs" data-selection-glide="pill" role="tablist" aria-label={t`Subtitle settings`}>{tabs.map(v=><button type="button" role="tab" aria-selected={tab===v.id} key={v.id} onClick={()=>setTab(v.id)}>{v.label}</button>)}<SelectionGlide kind="pill" selection={tab} keyboard/></div>}
    {(tab==='appearance'||words.length>0)&&<SubtitleAppearance/>}
    {(tab==='behavior'||words.length>0)&&<Behavior/>}
    {scope&&(tab==='sources'||words.length>0)&&<Sources key={scope.profileId} scope={scope}/>}
  </div>;
}
