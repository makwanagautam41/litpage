// Mobile-only settings route: /<domain>/settings shows the section list; picking a section navigates to
// /<domain>/settings/<key> which slides in from the right with a Back button. Desktop keeps the modal.
import { isSpaceAdmin } from '@nc/shared/permissions.ts';
import { Icon } from '../../components/Icon.tsx';
import { useCurrentSpace, useCurrentUser } from '../../lib/hooks.ts';
import { useSession } from '../../lib/store/session.ts';
import { navigate, spaceDomain } from '../../lib/router.ts';
import { UserAvatar } from './ui.tsx';
import { t } from '../shell/i18n.ts';
import { navGroups, normalizeSettingsKey, renderSettingsSection, visible, type NavAccess } from './SettingsModal.tsx';
import './MobileSettingsPage.css';

export function MobileSettingsPage({ section }: { section?: string }) {
  const space = useCurrentSpace();
  const uid = useSession((s) => s.userId) ?? '';
  const domain = spaceDomain(useSession((s) => s.spaceId));
  const user = useCurrentUser();
  const admin = isSpaceAdmin(space, uid);
  const access: NavAccess = { admin, owner: (space?.permissions ?? []).some((p) => p.user_id === uid && (p.role as string) === 'owner'), enterprise: space?.plan_type === 'enterprise' };

  const groups = navGroups()
    .map((g) => ({ ...g, items: g.items.filter((it) => visible(it, access)) }))
    .filter((g) => g.items.length);
  const key = section ? normalizeSettingsKey(section, access) : null;
  const item = key ? groups.flatMap((g) => g.items).find((it) => it.key === key) : null;
  const goList = () => navigate(`/${domain}/settings`);
  const close = () => navigate(`/${domain}/library/recents`);

  return (
    <div className="nc-mset">
      {!key ? (
        <div className="nc-mset-list">
          <div className="nc-mset-top">
            <button type="button" className="nc-mset-icon-btn" onClick={close} aria-label={t('lp.settings.close', 'Close')}>
              <Icon name="x" size={20} />
            </button>
            <div className="nc-mset-title">{t('lp.settings.settings_members', 'Settings & members')}</div>
          </div>
          <div className="nc-mset-scroll">
            {groups.map((g) => (
              <div key={g.title} className="nc-mset-group">
                <div className="nc-mset-group-title">{g.title}</div>
                {g.items.map((it) => (
                  <button key={it.key} type="button" className="nc-mset-row" onClick={() => navigate(`/${domain}/settings/${it.key}`)}>
                    <span className="nc-mset-row-icon">
                      {it.icon === 'avatar' ? <UserAvatar user={user} size={20} /> : <Icon name={it.icon} size={19} />}
                    </span>
                    <span className="nc-mset-row-label">{it.key === 'account' ? user?.name || user?.email || it.label : it.label}</span>
                    <Icon name="arrowChevronSingleRightSmall" size={16} className="nc-mset-row-arrow" />
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="nc-mset-detail">
          <div className="nc-mset-detail-head">
            <button type="button" className="nc-mset-back" onClick={goList} aria-label={t('lp.settings.back', 'Back')}>
              <Icon name="arrowLeft" size={18} />
              <span>{t('lp.settings.settings', 'Settings')}</span>
            </button>
            <span className="nc-mset-detail-label">{item ? (item.key === 'account' ? user?.name || user?.email || item.label : item.label) : t('lp.settings.settings', 'Settings')}</span>
          </div>
          <div className="nc-mset-detail-scroll">
            <div className="nc-set-scroller">
              <div className="nc-set-column">{renderSettingsSection(key)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
