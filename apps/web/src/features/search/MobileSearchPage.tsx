// Mobile-only universal search page (/<domain>/search). Desktop keeps the Quick Find modal.
// Choose what to search (Pages by default, People, Teamspaces, Templates) and where (whole workspace
// or inside one page). Search inputs never auto-focus.
import { useEffect, useMemo, useState } from 'react';
import type { BlockRecord, SpaceRecord, TeamRecord, UserRecord } from '@nc/shared/records.ts';
import { Icon } from '../../components/Icon.tsx';
import { openMenu } from '../../components/Menu.tsx';
import { openOverlay, PopoverSurface } from '../../components/overlay.tsx';
import { api } from '../../lib/api.ts';
import { ancestorsOf } from '../../lib/blocks.ts';
import { records } from '../../lib/store/records.ts';
import { useSession } from '../../lib/store/session.ts';
import { useTableVersion } from '../../lib/hooks.ts';
import { navigate, openPage, spaceDomain } from '../../lib/router.ts';
import { PageIcon } from '../shell/PageIcon.tsx';
import { openTeamspaceSettings } from '../shell/teamspaces.tsx';
import { pageTitle } from '../page/pageActions.ts';
import { getLocale, t } from '../shell/i18n.ts';
import { loadTemplates, type TemplateInfo } from '../templates/api.ts';
import './MobileSearchPage.css';

type SearchKind = 'pages' | 'people' | 'teams' | 'templates';

interface Result {
  id: string;
  kind: SearchKind;
  pageId?: string;
  userId?: string;
  teamId?: string;
  templateId?: string;
  title: string;
  subtitle?: string;
  edited?: number;
}

const KINDS: { id: SearchKind; label: string; icon: string }[] = [
  { id: 'pages', label: 'Pages', icon: 'pageEmpty' },
  { id: 'people', label: 'People', icon: 'person' },
  { id: 'teams', label: 'Teamspaces', icon: 'building' },
  { id: 'templates', label: 'Templates', icon: 'template' },
];

function timeAgo(ts: number): string {
  const ko = getLocale() === 'ko-KR';
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return ko ? '지금' : 'Just now';
  const m = Math.floor(s / 60);
  if (m < 60) return ko ? `${m}분 전` : `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return ko ? `${h}시간 전` : `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return ko ? `${d}일 전` : `${d}d ago`;
  return new Date(ts).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' });
}

function spaceMemberIds(): string[] {
  const { spaceId, userId } = useSession.getState();
  const space = records.get<SpaceRecord>('space', spaceId);
  const ids = (space?.permissions ?? []).filter((p) => p.type === 'user_permission' && p.user_id && p.role !== 'none').map((p) => p.user_id!);
  const unique = [...new Set(ids)];
  unique.sort((a, b) => (a === userId ? -1 : b === userId ? 1 : 0));
  return unique;
}

function titleOf(id: string): string {
  return pageTitle(records.get<BlockRecord>('block', id)) || t('lp.search.untitled', 'Untitled');
}

/** Scope picker: whole workspace, or restrict results to one page and its subpages. */
function ScopePicker({ close, value, onPick }: { close: () => void; value: string | null; onPick: (id: string | null) => void }) {
  const spaceId = useSession((s) => s.spaceId);
  const [query, setQuery] = useState('');
  const [pages, setPages] = useState<{ id: string; title: string }[]>([]);
  useTableVersion(['block']);

  useEffect(() => {
    let alive = true;
    const tm = setTimeout(async () => {
      try {
        const ids = query.trim()
          ? (await api<{ results: { id: string }[]; recordMap: any }>('searchWorkspace', { query: query.trim(), spaceId, limit: 30, filters: { titleOnly: true } })).results.map((r) => r.id)
          : [];
        if (!alive) return;
        if (query.trim()) setPages(ids.map((id) => ({ id, title: titleOf(id) })));
        else setPages(records.all<BlockRecord>('block').filter((b) => b.space_id === spaceId && b.alive !== false && (b.type === 'page' || b.type === 'collection_view_page')).slice(0, 30).map((b) => ({ id: b.id, title: pageTitle(b) || t('lp.search.untitled', 'Untitled') })));
      } catch {
        /* keep previous pages */
      }
    }, query.trim() ? 120 : 0);
    return () => { alive = false; clearTimeout(tm); };
  }, [query, spaceId]);

  const pick = (id: string | null) => { onPick(id); close(); };
  return (
    <PopoverSurface width={280} maxHeight={360}>
      <div className="nc-menu-search">
        <div className="nc-input">
          <Icon name="search" size={16} style={{ color: 'var(--lp-icon-secondary)', marginInlineEnd: 6, flexShrink: 0 }} />
          <input placeholder={t('lp.search.search_pages', 'Search pages')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>
      <div className="lit-scroller vertical nc-menu-scroll">
        <button type="button" className={`nc-msearch-scope-row ${!value ? 'active' : ''}`} onClick={() => pick(null)}>
          <Icon name="globe" size={16} />
          <span>{t('lp.search.whole_workspace', 'Whole workspace')}</span>
          {!value && <Icon name="check" size={16} />}
        </button>
        {pages.map((p) => (
          <button key={p.id} type="button" className={`nc-msearch-scope-row ${value === p.id ? 'active' : ''}`} onClick={() => pick(p.id)}>
            <Icon name="pageEmpty" size={16} />
            <span className="nc-ellipsis">{p.title}</span>
            {value === p.id && <Icon name="check" size={16} />}
          </button>
        ))}
        {!pages.length && <div className="nc-msearch-empty">{t('lp.search.no_matches', 'No matches')}</div>}
      </div>
    </PopoverSurface>
  );
}

export function MobileSearchPage() {
  const spaceId = useSession((s) => s.spaceId);
  const domain = spaceDomain(spaceId);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<SearchKind>('pages');
  const [scopePageId, setScopePageId] = useState<string | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  useTableVersion(['block']);

  const scopeTitle = useMemo(() => (scopePageId ? titleOf(scopePageId) : ''), [scopePageId, results]);
  const kindLabel = KINDS.find((k) => k.id === kind)?.label ?? 'Pages';
  const kindIcon = KINDS.find((k) => k.id === kind)?.icon ?? 'pageEmpty';

  useEffect(() => {
    let alive = true;
    const q = query.trim();
    setLoading(true);
    const tm = setTimeout(async () => {
      try {
        if (kind === 'pages') {
          if (!q && !scopePageId) {
            const res = await api<{ pages: { id: string; visitedAt: number }[]; recordMap: any }>('listRecentPages', { spaceId, limit: 50 });
            if (!alive) return;
            records.mergeRecordMap(res.recordMap);
            setResults(res.pages.map((p) => ({ id: p.id, kind: 'pages' as const, pageId: p.id, title: titleOf(p.id), edited: p.visitedAt })));
          } else if (!q && scopePageId) {
            if (!alive) return;
            setResults(records.all<BlockRecord>('block')
              .filter((b) => b.space_id === spaceId && b.alive !== false && (b.type === 'page' || b.type === 'collection_view_page') && ancestorsOf(b.id).some((a) => a.id === scopePageId))
              .map((b) => ({ id: b.id, kind: 'pages' as const, pageId: b.id, title: pageTitle(b) || t('lp.search.untitled', 'Untitled') })));
          } else {
            const res = await api<{ results: { id: string; navigate?: { pageId: string } }[]; recordMap: any }>('searchWorkspace', {
              query: q, spaceId, limit: 60, source: 'quick_find',
              filters: scopePageId ? { ancestorIds: [scopePageId] } : {},
              sort: { field: 'relevance', direction: 'desc' },
            });
            if (!alive) return;
            records.mergeRecordMap(res.recordMap);
            setResults(res.results.map((r) => {
              const id = r.navigate?.pageId ?? r.id;
              return { id, kind: 'pages' as const, pageId: id, title: titleOf(id) };
            }));
          }
        } else if (kind === 'people') {
          if (!q) {
            if (!alive) return;
            setResults(spaceMemberIds().map((uid) => {
              const u = records.get<UserRecord>('lit_user', uid);
              return { id: uid, kind: 'people' as const, userId: uid, title: u?.name || u?.email || uid, subtitle: u?.email };
            }));
          } else {
            const res = await api<{ userIds: string[]; recordMap: any }>('searchPeople', { spaceId, query: q, limit: 20 });
            if (!alive) return;
            records.mergeRecordMap(res.recordMap);
            setResults(res.userIds.map((uid) => {
              const u = records.get<UserRecord>('lit_user', uid);
              return { id: uid, kind: 'people' as const, userId: uid, title: u?.name || u?.email || uid, subtitle: u?.email };
            }));
          }
        } else if (kind === 'teams') {
          if (!alive) return;
          setResults((records.all<TeamRecord>('team') as TeamRecord[])
            .filter((tm) => tm.space_id === spaceId && tm.alive !== false && (!q || tm.name.toLowerCase().includes(q.toLowerCase())))
            .map((tm) => ({ id: tm.id, kind: 'teams' as const, teamId: tm.id, title: tm.name })));
        } else {
          const templates: TemplateInfo[] = await loadTemplates();
          if (!alive) return;
          setResults(templates
            .filter((tp) => !q || `${tp.name} ${tp.description} ${tp.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
            .map((tp) => ({ id: tp.id, kind: 'templates' as const, templateId: tp.id, title: tp.name, subtitle: tp.description })));
        }
      } catch {
        /* keep previous results */
      } finally {
        if (alive) setLoading(false);
      }
    }, q ? 150 : 0);
    return () => { alive = false; clearTimeout(tm); };
  }, [query, spaceId, kind, scopePageId]);

  const open = (r: Result) => {
    if (r.kind === 'pages' && r.pageId) openPage(r.pageId);
    else if (r.kind === 'people' && r.userId) navigate(`/${domain}/people/${r.userId}`);
    else if (r.kind === 'teams' && r.teamId) openTeamspaceSettings(r.teamId);
    else if (r.kind === 'templates' && r.templateId) navigate(`/${domain}/marketplace/templates/${encodeURIComponent(r.templateId)}`);
  };

  const close = () => navigate(`/${domain}/library/recents`);

  const rowIcon = (r: Result) => {
    if (r.kind === 'pages') return <PageIcon block={records.get<BlockRecord>('block', r.pageId ?? '')} size={19} />;
    if (r.kind === 'people') return <Icon name="person" size={19} />;
    if (r.kind === 'teams') return <Icon name="building" size={19} />;
    return <Icon name="template" size={19} />;
  };

  return (
    <div className="nc-msearch">
      <div className="nc-msearch-head">
        <button type="button" className="nc-msearch-close" onClick={close} aria-label={t('lp.shell.close', 'Close')} title={t('lp.shell.close', 'Close')}>
          <Icon name="x" size={20} />
        </button>
        <div className="nc-msearch-title">{t('lp.search.search_litpage', 'Search')}</div>
      </div>

      <div className="nc-msearch-input-wrap">
        <Icon name="search" size={18} className="nc-msearch-icon" />
        <input
          type="search"
          className="nc-msearch-input"
          placeholder={t('lp.search.ask_anything_or_search', 'Search pages…')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t('lp.search.search_litpage', 'Search Litpage')}
        />
        {query && (
          <button type="button" className="nc-msearch-clear" aria-label="Clear" onClick={() => setQuery('')}>
            <Icon name="xSmall" size={16} />
          </button>
        )}
      </div>

      <div className="nc-msearch-controls">
        <button
          type="button"
          className="nc-msearch-chip"
          onClick={(e) => openMenu(e.currentTarget, {
            width: 190,
            sections: [{ items: KINDS.map((k) => ({ label: k.label, icon: k.icon, checked: kind === k.id, onSelect: () => setKind(k.id) })) }],
          }, { placement: 'bottom-start' })}
        >
          <Icon name={kindIcon} size={15} />
          <span>{kindLabel}</span>
          <Icon name="arrowChevronSingleDownSmall" size={14} />
        </button>
        <button
          type="button"
          className={`nc-msearch-chip ${scopePageId ? 'scoped' : ''}`}
          onClick={(e) => openOverlay((done) => <ScopePicker close={done} value={scopePageId} onPick={setScopePageId} />, { anchor: e.currentTarget, placement: 'bottom-start', offset: 4 })}
        >
          <Icon name="filter" size={15} />
          <span className="nc-ellipsis">{scopePageId ? scopeTitle : t('lp.search.whole_workspace', 'Whole workspace')}</span>
          <Icon name="arrowChevronSingleDownSmall" size={14} />
        </button>
      </div>

      <div className="nc-msearch-body">
        <div className="nc-msearch-label">
          {query.trim() ? t('lp.search.search_results_0144', 'Search results') : kind === 'pages' && !scopePageId ? t('lp.search.recent', 'Recent') : t('lp.search.all', 'All')}
        </div>
        {loading && <div className="nc-msearch-empty">{t('lp.common.loading', 'Searching…')}</div>}
        {!loading && results.length === 0 && <div className="nc-msearch-empty">{t('lp.search.no_matches', 'No matches')}</div>}
        {!loading && results.map((r) => (
          <button key={`${r.kind}:${r.id}`} type="button" className="nc-msearch-row" onClick={() => open(r)}>
            <span className="nc-msearch-row-icon">{rowIcon(r)}</span>
            <span className="nc-msearch-row-text">
              <span className="nc-msearch-row-title">{r.title}</span>
              {(r.subtitle || r.edited) && <span className="nc-msearch-row-meta">{r.subtitle ?? (r.edited ? timeAgo(r.edited) : '')}</span>}
            </span>
            <Icon name="arrowChevronSingleRightSmall" size={16} className="nc-msearch-row-arrow" />
          </button>
        ))}
        {kind === 'pages' && !scopePageId && !query.trim() && results.length > 0 && (
          <a className="nc-msearch-all" href={`/${domain}/library/recents`} onClick={(e) => { e.preventDefault(); navigate(`/${domain}/library/recents`); }}>
            {t('lp.search.view_all', 'View all')}
          </a>
        )}
      </div>
    </div>
  );
}
