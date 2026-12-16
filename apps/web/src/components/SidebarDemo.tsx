import React from 'react';
import { useUI } from '../lib/store/ui.ts';
import { useLocation } from '../lib/router.ts';

export function SidebarDemo() {
  const open = useUI((s) => s.sidebarOpen);
  const { sidebar } = useLocation();
  
  return (
    <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto' }}>
      <h2>Sidebar Demo</h2>
      <div>
        <strong>Sidebar State:</strong> {open ? 'Open' : 'Closed'}
      </div>
      <div>
        <strong>URL Sidebar Param:</strong> {sidebar !== null ? (sidebar ? '?sidebar=1 (open)' : '?sidebar=0 (closed)') : 'Using saved default'}
      </div>
      <div>
        <strong>Navigation:</strong> Use ?sidebar=1 or ?sidebar=0 in URL to control sidebar
      </div>
    </div>
  );
}
