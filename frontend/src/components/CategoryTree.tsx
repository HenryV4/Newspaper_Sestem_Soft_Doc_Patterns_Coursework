import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { CategoryNode } from '../api/types';
import { cx } from '../utils';

function contains(node: CategoryNode, id: number | undefined): boolean {
  return id !== undefined && (node.id === id || node.children.some((c) => contains(c, id)));
}

function Node({ node, selected, onSelect, depth }: { node: CategoryNode; selected?: number; onSelect: (id: number) => void; depth: number }) {
  const [open, setOpen] = useState(contains(node, selected));
  const hasKids = node.children.length > 0;
  return (
    <li>
      <div
        className={cx(
          'group flex items-center rounded-md pr-2 text-sm',
          selected === node.id ? 'bg-brand-50 font-semibold text-brand-700' : 'text-stone-700 hover:bg-stone-100',
        )}
        style={{ paddingLeft: depth * 12 }}
      >
        <button type="button" className="p-1.5 text-stone-400" onClick={() => setOpen(!open)} aria-label={open ? 'Collapse' : 'Expand'} disabled={!hasKids}>
          {hasKids ? open ? <ChevronDown size={14} /> : <ChevronRight size={14} /> : <span className="inline-block w-3.5" />}
        </button>
        <button type="button" className="flex-1 py-1.5 text-left" onClick={() => onSelect(node.id)}>
          {node.name}
        </button>
        <span className="text-xs text-stone-400">{node.articleCount}</span>
      </div>
      {hasKids && open && (
        <ul>
          {node.children.map((c) => (
            <Node key={c.id} node={c} selected={selected} onSelect={onSelect} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Collapsible category hierarchy (Composite). Selecting a parent includes all of its sub-categories. */
export function CategoryTree({ tree, selected, onSelect, onClear }: { tree: CategoryNode[]; selected?: number; onSelect: (id: number) => void; onClear: () => void }) {
  return (
    <nav aria-label="Categories" className="card p-3">
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="font-serif text-base font-bold">Sections</h2>
        {selected !== undefined && (
          <button className="text-xs font-semibold text-brand-600 hover:underline" onClick={onClear}>
            Show all
          </button>
        )}
      </div>
      <ul>
        {tree.map((n) => (
          <Node key={n.id} node={n} selected={selected} onSelect={onSelect} depth={0} />
        ))}
      </ul>
    </nav>
  );
}
