import { useTranslation } from 'react-i18next'
import { Alert, Card, Segmented, Select, Space, Tag, Typography, message } from 'antd'
import { CopyName } from '../common/CopyName'
import { LevelConfig } from '../common/LevelConfig'
import { searchMatcher } from '../common/searchMatch'
import type { GunsmithTask } from '../../api/client'
import type { GunsmithGoal } from '../../api/requestDomain'
import type { TraderLevels } from '../../solver/types'

const { Text, Title } = Typography

/** The unchecked requirements the live tasks use today; a new one is shown under the source's own name. */
const UNCHECKED_LABEL: Record<string, string> = { width: 'constraints.inventory_width', height: 'constraints.inventory_height' }

interface GunsmithPanelProps {
  gunsmithTasks: GunsmithTask[]
  /** The live task list could not be read; these are the saved tasks. */
  tasksSaved: boolean
  onTaskChange: (id: string) => void
  selectedTask: GunsmithTask | undefined
  goal: GunsmithGoal
  onGoalChange: (v: GunsmithGoal) => void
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
  const [messageApi, contextHolder] = message.useMessage()
  const copyText = (text: string) => {
    const successMsg = t('toast.copied')
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => messageApi.success(successMsg))
    } else {
      const textArea = document.createElement('textarea')
      textArea.value = text
      textArea.style.position = 'fixed'
      textArea.style.left = '-9999px'
      document.body.appendChild(textArea)
      textArea.select()
      document.execCommand('copy')
      document.body.removeChild(textArea)
      messageApi.success(successMsg)
    }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {contextHolder}
      <Card size="small" title={<span style={{ userSelect: 'none' }}>{t('gunsmith.select_task')}</span>}>
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Select showSearch style={{ width: '100%' }} value={props.selectedTask?.id} onChange={props.onTaskChange} filterOption={(input, option) => searchMatcher(input)(option?.label)} options={props.gunsmithTasks.map(task => ({ value: task.id, label: `${task.task_name} - ${task.weapon_name}` }))} />
          {props.tasksSaved && <Alert type="warning" showIcon title={t('gunsmith.saved_list')} />}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <Text type="secondary" style={{ fontSize: 12 }}>{t('gunsmith.goal')}</Text>
            <Segmented
              size="small"
              aria-label={t('gunsmith.goal')}
              value={props.goal}
              onChange={props.onGoalChange}
              options={[{ label: t('gunsmith.goal_cheapest'), value: 'cheapest' }, { label: t('gunsmith.goal_stats'), value: 'stats' }]}
            />
          </div>
        </Space>
      </Card>
      {props.selectedTask && (
        <Card size="small" title={<span style={{ userSelect: 'none' }}>{props.selectedTask.task_name}</span>}>
          <Space orientation="vertical" style={{ width: '100%' }}>
            {props.selectedTask.weapon_image && (
              <img src={props.selectedTask.weapon_image} alt="" style={{ width: '100%', maxHeight: 120, objectFit: 'contain' }} />
            )}
            <Title level={5} style={{ margin: 0, textAlign: 'center' }}>
              <CopyName name={props.selectedTask.weapon_name} copy={copyText} />
            </Title>
            <div>
              <Text strong>{t('gunsmith.constraints')}</Text>
              <div style={{ marginTop: 8 }}>
                <Space wrap>
                  {props.selectedTask.constraints.min_ergonomics && <Tag color="blue">{t('constraints.min_ergo_tag')} {props.selectedTask.constraints.min_ergonomics}</Tag>}
                  {props.selectedTask.constraints.max_recoil_sum && <Tag color="green">{t('constraints.max_recoil_sum_tag')} {props.selectedTask.constraints.max_recoil_sum}</Tag>}
                  {props.selectedTask.constraints.min_mag_capacity && <Tag color="purple">{t('constraints.min_mag_capacity_tag')} {props.selectedTask.constraints.min_mag_capacity}</Tag>}
                  {props.selectedTask.constraints.max_mag_capacity && <Tag color="purple">{t('constraints.max_mag_capacity_tag')} {props.selectedTask.constraints.max_mag_capacity}</Tag>}
                  {props.selectedTask.constraints.min_sighting_range && <Tag color="cyan">{t('constraints.min_sighting_range_tag')} {props.selectedTask.constraints.min_sighting_range}</Tag>}
                  {props.selectedTask.constraints.max_weight && <Tag color="orange">{t('constraints.max_weight_tag')} {props.selectedTask.constraints.max_weight}kg</Tag>}
                </Space>
              </div>
            </div>
            {props.selectedTask.unchecked.length > 0 && (
              <div>
                <Text strong>{t('gunsmith.unchecked')}</Text>
                <div style={{ marginTop: 8 }}>
                  <Space wrap>{props.selectedTask.unchecked.map(r => <Tag key={`${r.attribute}${r.compare}`}>{r.attribute in UNCHECKED_LABEL ? t(UNCHECKED_LABEL[r.attribute]) : r.attribute} {r.compare === '<=' ? '≤' : '≥'} {r.value}</Tag>)}</Space>
                </div>
              </div>
            )}
            {props.selectedTask.required_item_names.length > 0 && (
              <div>
                <Text strong>{t('gunsmith.required_items')}</Text>
                <div style={{ marginTop: 8 }}>
                  <Space wrap>{props.selectedTask.required_item_names.map((name, i) => <Tag key={i}>{name}</Tag>)}</Space>
                </div>
              </div>
            )}
            {(props.selectedTask.implicit_required_item_names?.length ?? 0) > 0 && (
              <div>
                <Text strong>{t('gunsmith.implicit_required_items')}</Text>
                <div style={{ marginTop: 8 }}>
                  <Space wrap>{(props.selectedTask.implicit_required_item_names ?? []).map((name, i) => <Tag key={i} color="default">{name}</Tag>)}</Space>
                </div>
              </div>
            )}
            {props.selectedTask.required_category_names.length > 0 && (
              <div>
                <Text strong>{t('gunsmith.required_categories')}</Text>
                <div style={{ marginTop: 8 }}>
                  <Space wrap>{props.selectedTask.required_category_names.map((group, i) => <Tag key={i}>{group.join(' / ')}</Tag>)}</Space>
                </div>
              </div>
            )}
          </Space>
        </Card>
      )}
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
    </div>
  )
}
