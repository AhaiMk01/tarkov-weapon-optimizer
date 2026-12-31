import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, Button, Select, Typography, theme } from 'antd'
import { GridIcon, GunsmithIcon, SearchIcon } from '../icons'
import { caliberLabel } from '../common/caliberLabels'
import { AmmoPicker, type AmmoPickerProps } from '../common/AmmoPicker'
import { PartIcon } from '../common/PartIcon'
import { CopyName } from '../common/CopyName'
import { LevelConfig } from '../common/LevelConfig'
import { ModGallery } from '../common/ModGallery'
import { OwnedPartList, UnsoldRequiredParts } from '../common/OwnedParts'
import { PanelLabel } from '../common/PanelLabel'
import { Section } from '../common/Section'
import { useCopyText } from '../common/useCopyText'
import { taskLabel, taskMatches } from './taskLabel'
import type { GunsmithTask, ModInfo } from '../../api/client'
import type { TraderLevels } from '../../solver/types'

const { Text } = Typography

/** The unchecked requirements the live tasks use today; a new one is shown under the source's own name. */
const UNCHECKED_LABEL: Record<string, string> = { width: 'constraints.inventory_width', height: 'constraints.inventory_height' }

type ShownConstraint = [key: string, op: '≥' | '≤', value: number | undefined, unitKey?: string]

const constraintsOf = (c: GunsmithTask['constraints']): ShownConstraint[] => ([
  ['min_ergo', '≥', c.min_ergonomics],
  ['max_recoil_sum', '≤', c.max_recoil_sum],
  ['min_mag_capacity', '≥', c.min_mag_capacity],
  ['max_mag_capacity', '≤', c.max_mag_capacity],
  ['min_sighting_range', '≥', c.min_sighting_range],
  ['max_weight', '≤', c.max_weight, 'ui.weight_unit'],
] satisfies ShownConstraint[]).filter(([, , value]) => value)

interface Spec { key: string; label: string; bound: string }
interface RequiredPart { key: string; name: string; icon?: string; cutout?: string }

function Requirements({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const { token } = theme.useToken()
  if (count === 0) return null
  return (
    <section>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <Text strong style={{ fontSize: 13 }}>{title}</Text>
        <span style={{ flexShrink: 0, minWidth: 18, padding: '0 5px', borderRadius: 6, background: token.colorFillTertiary, color: token.colorTextSecondary, fontSize: 11, lineHeight: '18px', textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
          {count}
        </span>
      </div>
      {children}
    </section>
  )
}

function SpecGrid({ specs, dashed = false }: { specs: Spec[]; dashed?: boolean }) {
  const { token } = theme.useToken()
  return (
    <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, margin: 0 }}>
      {specs.map(({ key, label, bound }) => (
        <div
          key={key}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '5px 8px',
            border: `1px ${dashed ? 'dashed' : 'solid'} ${dashed ? token.colorBorder : token.colorBorderSecondary}`,
            borderRadius: 6,
            background: token.colorFillQuaternary,
            fontSize: 12,
            lineHeight: 1.4,
          }}
        >
          <dt style={{ minWidth: 0, overflowWrap: 'anywhere', color: token.colorTextSecondary }}>{label}</dt>
          <dd style={{ margin: 0, whiteSpace: 'nowrap', color: token.colorText, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{bound}</dd>
        </div>
      ))}
    </dl>
  )
}

function RequiredList({ parts, fallback }: { parts: RequiredPart[]; fallback: ReactNode }) {
  const { token } = theme.useToken()
  const hairline = `1px solid ${token.colorBorderSecondary}`
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, border: hairline, borderRadius: 6, background: token.colorFillQuaternary }}>
      {parts.map(({ key, name, icon, cutout }, i) => (
        <li key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderTop: i > 0 ? hairline : undefined }}>
          <PartIcon src={icon} cutout={cutout} size={24} fallback={fallback} />
          <span style={{ minWidth: 0, overflowWrap: 'anywhere', color: token.colorText, fontSize: 13, lineHeight: 1.35 }}>{name}</span>
        </li>
      ))}
    </ul>
  )
}

function TaskDetails({ task, caliber, partsById, copy }: { task: GunsmithTask; caliber: string; partsById: ReadonlyMap<string, ModInfo>; copy: (text: string) => void }) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const partsOf = (ids: string[], names: string[]): RequiredPart[] => ids.map((id, i) => ({ key: id, name: names[i], icon: partsById.get(id)?.icon, cutout: partsById.get(id)?.cutout }))
  const constraints = constraintsOf(task.constraints).map(([key, op, value, unitKey]): Spec => ({
    key, label: t(`constraints.${key}_tag`), bound: `${op} ${value}${unitKey ? ` ${t(unitKey)}` : ''}`,
  }))
  const unchecked = task.unchecked.map((r): Spec => ({
    key: `${r.attribute}${r.compare}`,
    label: r.attribute in UNCHECKED_LABEL ? t(UNCHECKED_LABEL[r.attribute]) : r.attribute,
    bound: `${r.compare === '<=' ? '≤' : '≥'} ${r.value}`,
  }))
  const required = partsOf(task.required_item_ids, task.required_item_names)
  const supporting = partsOf(task.implicit_required_item_ids ?? [], task.implicit_required_item_names ?? [])
  const categories = task.required_category_names.map((group, i): RequiredPart => ({ key: String(i), name: group.join(' / ') }))
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, border: `1px solid ${token.colorBorderSecondary}`, borderRadius: 6, background: token.colorFillQuaternary }}>
        {task.weapon_image && <img className="lit-picture" src={task.weapon_image} alt="" style={{ flexShrink: 0, width: 112, height: 56, objectFit: 'contain' }} />}
        <div style={{ minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.35 }}>
          <CopyName name={task.weapon_name} copy={copy} style={{ maxWidth: '100%', textAlign: 'start' }} />
          <Text type="secondary" style={{ display: 'block', fontSize: 12 }}>{[task.task_name, caliberLabel(caliber)].filter(Boolean).join(' · ')}</Text>
        </div>
      </div>
      <Requirements title={t('gunsmith.constraints')} count={constraints.length}><SpecGrid specs={constraints} /></Requirements>
      <Requirements title={t('gunsmith.unchecked')} count={unchecked.length}><SpecGrid specs={unchecked} dashed /></Requirements>
      <Requirements title={t('gunsmith.required_items')} count={required.length}><RequiredList parts={required} fallback={<GunsmithIcon />} /></Requirements>
      <Requirements title={t('gunsmith.implicit_required_items')} count={supporting.length}><RequiredList parts={supporting} fallback={<GunsmithIcon />} /></Requirements>
      <Requirements title={t('gunsmith.required_categories')} count={categories.length}><RequiredList parts={categories} fallback={<GridIcon />} /></Requirements>
    </>
  )
}

interface GunsmithPanelProps {
  gunsmithTasks: GunsmithTask[]
  /** The live task list could not be read; these are the saved tasks. */
  tasksSaved: boolean
  onTaskChange: (id: string) => void
  selectedTask: GunsmithTask | undefined
  caliber: string
  parts: ModInfo[]
  ownedModIds: string[]
  onOwnedModIdsChange: (v: string[]) => void
  onToggleModOwned: (id: string) => void
  unsoldIds: ReadonlySet<string>
  ammo: AmmoPickerProps
  fleaAvailable: boolean
  onFleaChange: (v: boolean) => void
  barterAvailable: boolean
  onBarterChange: (v: boolean) => void
  barterExcludeDogtags: boolean
  onBarterExcludeDogsChange: (v: boolean) => void
  playerLevel: number
  onPlayerLevelChange: (v: number) => void
  traderLevels: TraderLevels
  onTraderLevelsChange: (v: TraderLevels) => void
}

export function GunsmithPanel(props: GunsmithPanelProps) {
  const { t } = useTranslation()
  const copy = useCopyText()
  const [galleryOpen, setGalleryOpen] = useState(false)
  const { selectedTask, parts, ownedModIds } = props
  const partsById = useMemo(() => new Map(parts.map(part => [part.id, part])), [parts])
  const requiredIds = selectedTask ? [...selectedTask.required_item_ids, ...(selectedTask.implicit_required_item_ids ?? [])] : []
  return (
    <>
      <Section label={<PanelLabel title={t('gunsmith.select_task')} />}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Select aria-label={t('gunsmith.select_task')} showSearch={{ searchIcon: <SearchIcon /> }} style={{ width: '100%' }} value={props.selectedTask?.id} onChange={props.onTaskChange} filterOption={(input, option) => option !== undefined && taskMatches(option.task, input)} options={props.gunsmithTasks.map(task => ({ value: task.id, label: taskLabel(task), task }))} />
          {props.tasksSaved && <Alert type="warning" showIcon title={t('gunsmith.saved_list')} />}
          {props.selectedTask && <TaskDetails task={props.selectedTask} caliber={props.caliber} partsById={partsById} copy={copy} />}
          {props.selectedTask && <AmmoPicker {...props.ammo} />}
          <UnsoldRequiredParts parts={parts.filter(part => requiredIds.includes(part.id))} unsoldIds={props.unsoldIds} ownedModIds={ownedModIds} onToggleOwned={props.onToggleModOwned} />
          <OwnedPartList parts={parts} ownedModIds={ownedModIds} onOwnedModIdsChange={props.onOwnedModIdsChange} hint={t('gunsmith.owned_hint')}>
            <Button block icon={<GridIcon />} style={{ marginTop: 6 }} disabled={parts.length === 0} onClick={() => setGalleryOpen(true)}>{t('gallery.browse_mods')}</Button>
          </OwnedPartList>
        </div>
      </Section>
      <ModGallery
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        mods={parts}
        ownedIds={ownedModIds}
        unsoldIds={props.unsoldIds}
        onToggleOwned={props.onToggleModOwned}
        onClearAll={() => props.onOwnedModIdsChange([])}
      />
      <LevelConfig
        fleaAvailable={props.fleaAvailable}
        onFleaChange={props.onFleaChange}
        barterAvailable={props.barterAvailable}
        onBarterChange={props.onBarterChange}
        barterExcludeDogtags={props.barterExcludeDogtags}
        onBarterExcludeDogsChange={props.onBarterExcludeDogsChange}
        playerLevel={props.playerLevel}
        onPlayerLevelChange={props.onPlayerLevelChange}
        traderLevels={props.traderLevels}
        onTraderLevelsChange={props.onTraderLevelsChange}
      />
    </>
  )
}
