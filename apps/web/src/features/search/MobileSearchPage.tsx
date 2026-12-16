// Mobile-only full-page search (/<domain>/search). Desktop keeps the Quick Find modal; this page is
// a simple, touch-friendly alternative opened from the bottom bar. Search inputs never auto-focus.
import { useEffect, useState } from 'react';
import type { BlockRecord, UserRecord } from '@nc/shared/records.ts';
import { Icon } from '../../components/Icon.tsx';
import { api } from '../../lib/api.ts';
import { records } from '../../lib/store/records.ts';
import { useSession } from '../../lib/store/session.ts';
import { useTableVersion } from '../../lib/hooks.ts';
import { navigate, openPage, spaceDomain } from '../../lib/router.ts';
import { PageIcon } from '../shell/PageIcon.tsx';
import { pageTitle } from '../page/pageActions.ts';
import { getLocale, t } from '../shell/i18n.ts';
import './MobileSearchPage.css';

interface Result {
  id: string;
  pageId: string;
  userId?: string;
  title: string;
  path?: string;
  edited?: number;
  person?: boolean;
}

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

export function MobileSearchPage() {
  const spaceId = useSession((s) => s.spaceId);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  useTableVersion(['block']);

  useEffect(() => {
    let alive = true;
    const searching = !!query.trim();
    setLoading(true);
    const tm = setTimeout(async () => {
      try {
        if (!searching) {
          const res = await api<{ pages: { id: string; visitedAt: number }[]; recordMap: any }>('listRecentPages', { spaceId, limit: 50 });
          if (!alive) return;
          records.mergeRecordMap(res.recordMap);
          setResults(res.pages.map((p) => {
            const b = records.get<BlockRecord>('block', p.id);
            return { id: p.id, pageId: p.id, title: pageTitle(b) || t('lp.search.untitled', 'Untitled'), edited: p.visitedAt };
          }));
        } else {
          const [res, people] = await Promise.all([
            api<{ results: { id: string; navigate?: { pageId: string } }[]; recordMap: any }>('searchWorkspace', {
              query: query.trim(), spaceId, limit: 60, source: 'quick_find',
              sort: { field: 'relevance', direction: 'desc' },
            }),
            api<{ userIds: string[]; recordMap: any }>('searchPeople', { spaceId, query: query.trim(), limit: 5 }).catch(() => null),
          ]);
          if (!alive) return;
          records.mergeRecordMap(res.recordMap);
          if (people) records.mergeRecordMap(people.recordMap);
          const pages: Result[] = res.results.map((r) => {
            const id = r.navigate?.pageId ?? r.id;
            const b = records.get<BlockRecord>('block', id);
            return { id, pageId: id, title: pageTitle(b) || t('lp.search.untitled', 'Untitled') };
          });
          const users: Result[] = people ? people.userIds.map((uid) => {
            const u = records.get<UserRecord>('lit_user', uid);
            return { id: `person:${uid}`, pageId: '', userId: uid, title: u?.name || u?.email || uid, person: true };
          }) : [];
          setResults([...pages, ...users]);
        }
      } catch {
        /* keep previous results */
      } finally {
        if (alive) setLoading(false);
      }
    }, searching ? 150 : 0);
    return () => {
      alive = false;
      clearTimeout(tm);
    };
  }, [query, spaceId]);

  const open = (r: Result) => {
    if (r.person && r.userId) navigate(`/${spaceDomain(spaceId)}/people/${r.userId}`);
    else openPage(r.pageId);
  };

  return (
    <div className="nc-msearch">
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
      <div className="nc-msearch-body">
        <div className="nc-msearch-label">{query.trim() ? t('lp.search.search_results_0144', 'Search results') : t('lp.search.recent', 'Recent')}</div>
        {loading && <div className="nc-msearch-empty">{t('lp.common.loading', 'Searching…')}</div>}
        {!loading && results.length === 0 && <div className="nc-msearch-empty">{t('lp.search.no_matches', 'No matches')}</div>}
        {!loading && results.map((r) => (
          <button key={r.id} type="button" className="nc-msearch-row" onClick={() => open(r)}>
            <span className="nc-msearch-row-icon">
              {r.person ? <Icon name="person" size={19} /> : <PageIcon block={records.get<BlockRecord>('block', r.pageId)} size={19} />}
            </span>
            <span className="nc-msearch-row-text">
              <span className="nc-msearch-row-title">{r.title}</span>
              {r.edited && <span className="nc-msearch-row-meta">{timeAgo(r.edited)}</span>}
            </span>
            <Icon name="arrowChevronSingleRightSmall" size={16} className="nc-msearch-row-arrow" />
          </button>
        ))}
        {!query.trim() && results.length > 0 && (
          <a className="nc-msearch-all" href={`/${spaceDomain(spaceId)}/library/recents`} onClick={(e) => { e.preventDefault(); navigate(`/${spaceDomain(spaceId)}/library/recents`); }}>
            {t('lp.search.view_all', 'View all')}
          </a>
        )}
      </div>
    </div>
  );
}
