/**
 * Assembly tree projection for the build manifest.
 *
 * Turns the flat occurrence list (`selected_items`) and physical attachment edges (`slot_pairs`) into a parent-before-child
 * tree rooted at the weapon receiver. Every installed occurrence stays distinct by `instanceId` (repeated templates in
 * different slots remain separate nodes), and preset-supplied occurrences are preserved in place with `fromPreset: true`
 * so attachment chains mounted on stock parts never break.
 */

import type { ItemDetail, OptimizeResponse } from '../../api/client';
import { supplyOf } from './manifest';

export interface ManifestTreeNode {
  item: ItemDetail;
  instanceId: string;
  /** Template slot id on the parent where this occurrence is mounted, when known from `slot_pairs`. */
  slotId?: string;
  /** Nesting depth from the weapon receiver (`0` = attached directly to the receiver). */
  depth: number;
  /** True when the selected base preset supplies this occurrence. */
  fromPreset: boolean;
  /** Direct children mounted onto slots of this occurrence, in placement order. */
  children: ManifestTreeNode[];
  /** Total number of nested occurrences under this node (all depths). */
  descendantCount: number;
}

export interface ManifestTableTreeRow extends ItemDetail {
  fromPreset: boolean;
  /** Omitted on leaf nodes so Ant Design Table only renders an expand toggle on parent rows. */
  children?: ManifestTableTreeRow[];
}

export type ManifestTreeInput = Pick<OptimizeResponse, 'selected_items' | 'slot_pairs' | 'selected_preset'>;

/**
 * Build the assembly hierarchy from `selected_items` and `slot_pairs`.
 *
 * - Keeps all installed occurrences (including base-preset stock parts) so child attachments always sit under their true parent.
 * - Guards against malformed/cyclic placement data and appends any unplaced occurrences as root leaves so no item is dropped.
 */
export function buildManifestTree(result: ManifestTreeInput): ManifestTreeNode[] {
  const items = result.selected_items ?? [];
  if (items.length === 0) return [];

  const hasPreset = result.selected_preset !== undefined;
  const itemByInstance = new Map<string, ItemDetail>();
  for (const item of items) {
    if (!itemByInstance.has(item.instanceId)) itemByInstance.set(item.instanceId, item);
  }

  const childrenByParent = new Map<string, Array<{ childId: string; slotId: string }>>();
  const placedChildren = new Set<string>();
  const rootEntries: Array<{ childId: string; slotId?: string }> = [];

  for (const p of result.slot_pairs ?? []) {
    if (!itemByInstance.has(p.childInstanceId)) continue;
    if (placedChildren.has(p.childInstanceId)) continue;
    placedChildren.add(p.childInstanceId);

    if (itemByInstance.has(p.parentInstanceId) && p.parentInstanceId !== p.childInstanceId) {
      let list = childrenByParent.get(p.parentInstanceId);
      if (!list) {
        list = [];
        childrenByParent.set(p.parentInstanceId, list);
      }
      list.push({ childId: p.childInstanceId, slotId: p.slotId });
    } else {
      rootEntries.push({ childId: p.childInstanceId, slotId: p.slotId });
    }
  }

  const visited = new Set<string>();

  const buildNode = (instanceId: string, slotId: string | undefined, depth: number): ManifestTreeNode | null => {
    if (visited.has(instanceId)) return null;
    const item = itemByInstance.get(instanceId);
    if (!item) return null;
    visited.add(instanceId);

    const children: ManifestTreeNode[] = [];
    let descendantCount = 0;
    for (const edge of childrenByParent.get(instanceId) ?? []) {
      const childNode = buildNode(edge.childId, edge.slotId, depth + 1);
      if (childNode) {
        children.push(childNode);
        descendantCount += 1 + childNode.descendantCount;
      }
    }

    return {
      item,
      instanceId,
      slotId,
      depth,
      fromPreset: hasPreset && supplyOf(item) === 'preset',
      children,
      descendantCount,
    };
  };

  const roots: ManifestTreeNode[] = [];
  for (const entry of rootEntries) {
    const node = buildNode(entry.childId, entry.slotId, 0);
    if (node) roots.push(node);
  }

  // Fallback for any occurrence not reached from the receiver (e.g. missing/cyclic slot_pairs): never drop an item.
  for (const item of items) {
    if (!visited.has(item.instanceId)) {
      const node = buildNode(item.instanceId, undefined, 0);
      if (node) roots.push(node);
    }
  }

  // Show multi-part assembly chains before standalone leaves (largest subtrees first); ties keep native slot order.
  const sortBranchesFirst = (nodes: ManifestTreeNode[]) => {
    for (const node of nodes) {
      if (node.children.length > 1) sortBranchesFirst(node.children);
    }
    if (nodes.length > 1) {
      nodes.sort((a, b) => b.descendantCount - a.descendantCount);
    }
  };
  sortBranchesFirst(roots);

  return roots;
}

/** Collect `instanceId`s of every node that has at least one child (in pre-order). */
export function collectExpandableKeys(nodes: readonly ManifestTreeNode[]): string[] {
  const keys: string[] = [];
  const walk = (list: readonly ManifestTreeNode[]) => {
    for (const node of list) {
      if (node.children.length > 0) {
        keys.push(node.instanceId);
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return keys;
}

/** Convert `ManifestTreeNode[]` to Ant Design `<Table>` nested row objects. */
export function toTableTreeData(nodes: readonly ManifestTreeNode[]): ManifestTableTreeRow[] {
  return nodes.map((node): ManifestTableTreeRow => {
    const row: ManifestTableTreeRow = {
      ...node.item,
      fromPreset: node.fromPreset,
    };
    if (node.children.length > 0) {
      row.children = toTableTreeData(node.children);
    }
    return row;
  });
}
