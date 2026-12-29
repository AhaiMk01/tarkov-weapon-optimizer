import { useTranslation } from 'react-i18next'
import { Tag, Typography, message, Grid, Tooltip, Collapse, Table } from 'antd'
import { ChevronIcon } from '../icons'
import { iconToast } from '../icons/toneIcon'
import { CopyName } from './CopyName'
import { TraderIcon, ItemRow, ItemNameCell } from '../ItemRow'
import type { OptimizeResponse, ItemDetail } from '../../api/client'
import { FocusTooltip } from './FocusTooltip'
import { RichTip } from './RichTip'
import { Stat } from './Stat'
import type { ManifestView } from './manifestView'

const { Text } = Typography

type Preset = NonNullable<OptimizeResponse['selected_preset']>

function PresetTooltipContent({ preset }: { preset: Preset }) {
  const img = preset.image_large ?? preset.icon
  if (!img) return null
  return (
    <RichTip heading={preset.name}>
      <img className="media-stage" src={img} alt="" style={{ width: 272, height: 145, objectFit: 'contain', display: 'block' }} />
    </RichTip>
  )
}

interface UsingPresetCardProps {
  preset: Preset
  /** The installed OCCURRENCES the preset supplies (`partitionManifest(...).preset`): one entry per copy, repeated templates are separate rows. */
  retainedItems?: ItemDetail[]
  /** Units the preset supplies (the sum of its component counts) against occurrences installed from it; the difference is stripped stock. */
  usage?: { supplied: number; installed: number }
  viewMode: ManifestView
  aside?: boolean
}

export function UsingPresetCard({ preset, retainedItems, usage, viewMode, aside = false }: UsingPresetCardProps) {
  const { t } = useTranslation()
  const screens = Grid.useBreakpoint()
  const isMobile = !screens.md
  const [messageApi, contextHolder] = message.useMessage()
  const copyText = (text: string) => {
    const successMsg = t('toast.copied')
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => messageApi.open(iconToast('success', successMsg)))
    } else {
      const textArea = document.createElement('textarea')
      textArea.value = text
      textArea.style.position = 'fixed'
      textArea.style.left = '-9999px'
      document.body.appendChild(textArea)
      textArea.select()
      document.execCommand('copy')
      document.body.removeChild(textArea)
      messageApi.open(iconToast('success', successMsg))
    }
  }
  const tooltipContent = <PresetTooltipContent preset={preset} />
  // The naked receiver is the base that is not a factory preset; its id is the receiver's own.
  const isFactoryPreset = preset.id !== preset.receiver_id
  // The player's own receiver: nothing could be bought as a base, so it costs nothing and has no seller.
  const ownedReceiver = preset.acquisition.source === 'owned'
  const summary = (
    <div style={{ display: 'flex', gap: '6px 12px', alignItems: 'center', flexWrap: 'wrap' }}>
      {preset.icon && (
        <Tooltip title={tooltipContent}>
          <img
            className="media-stage"
            src={preset.icon}
            alt=""
            style={{ width: 64, height: 32, objectFit: 'contain', flexShrink: 0 }}
          />
        </Tooltip>
      )}
      <div style={{ flex: 1, minWidth: 150 }}>
        <FocusTooltip title={tooltipContent}>
          <CopyName name={preset.name} copy={copyText} style={{ display: 'block', fontSize: 13, lineHeight: 1.3 }} />
        </FocusTooltip>
        {ownedReceiver ? (
          <FocusTooltip title={<RichTip>{t('ui.owned_receiver_tooltip')}</RichTip>}>
            <Text type="secondary" tabIndex={0} style={{ fontSize: 11, cursor: 'help' }}>{t('ui.owned_receiver', { name: preset.name })}</Text>
          </FocusTooltip>
        ) : (
          <Text type="secondary" style={{ fontSize: 11 }}>{isFactoryPreset ? t('ui.base_preset_used') : t('ui.naked_receiver')}</Text>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        {ownedReceiver ? (
          <FocusTooltip title={<RichTip>{t('ui.owned_receiver_tooltip')}</RichTip>}>
            <Tag tabIndex={0} style={{ margin: 0 }}>{t('ui.acq_owned')}</Tag>
          </FocusTooltip>
        ) : (
          <>
            <TraderIcon source={preset.source} traderLevel={preset.trader_level} barterRequirements={preset.barter_requirements} size={28} />
            <Stat kind="price" value={preset.price} />
          </>
        )}
      </div>
    </div>
  )
  if (!retainedItems?.length) return <div className="band band-raised">{contextHolder}{summary}</div>
  return (
    <div className="band-raised">
      {contextHolder}
      <Collapse
        ghost
        className="section section-flush"
        defaultActiveKey={aside ? ['retained'] : []}
        collapsible="icon"
        expandIconPlacement="end"
        expandIcon={({ isActive }) => (
          <Text type="secondary" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span className={isMobile || aside ? 'visually-hidden' : undefined}>{t('ui.retained_from_preset_short')}</span>
            <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }} title={usage ? t('ui.preset_usage_tooltip', { installed: usage.installed, supplied: usage.supplied }) : undefined}>
              {usage ? `${usage.installed}/${usage.supplied}` : retainedItems.length}
            </span>
            <ChevronIcon rotate={isActive ? 180 : 0} />
          </Text>
        )}
        items={[{
          key: 'retained',
          label: summary,
          children: (
            <div className="band-rows">
              {viewMode === 'table' && !aside ? (
                <Table
                  dataSource={retainedItems}
                  rowKey="instanceId"
                  pagination={false}
                  size="small"
                  scroll={{ x: 'max-content' }}
                  columns={[
                    {
                      title: t('ui.table_item'),
                      key: 'name',
                      render: (_: unknown, record: ItemDetail) => <ItemNameCell item={record} />,
                    },
                    {
                      title: t('sidebar.ergonomics'),
                      dataIndex: 'ergonomics',
                      key: 'ergonomics',
                      width: 100,
                      align: 'right' as const,
                      render: (val: number) => val !== 0 && <Stat kind="partErgo" value={val} />,
                    },
                    {
                      title: t('item.recoil'),
                      dataIndex: 'recoil_modifier',
                      key: 'recoil',
                      width: 100,
                      align: 'right' as const,
                      render: (val: number) => val !== 0 && <Stat kind="partRecoil" value={val} />,
                    },
                    {
                      title: t('ui.weight_label'),
                      dataIndex: 'weight',
                      key: 'weight',
                      width: 100,
                      align: 'right' as const,
                      render: (val?: number) => val ? <Stat kind="weight" value={val} /> : null,
                    },
                    {
                      title: t('ui.table_category'),
                      dataIndex: 'category',
                      key: 'category',
                      render: (_: string, record: ItemDetail) => <Text type="secondary" style={{ fontSize: 12 }}>{record.handbook_categories?.[0] ?? record.category?.split(/->|>|\//).pop()?.trim()}</Text>,
                    },
                  ]}
                />
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 480px), 1fr))' }}>
                  {retainedItems.map(item => <ItemRow key={item.instanceId} item={item} hidePrice />)}
                </div>
              )}
            </div>
          ),
        }]}
      />
    </div>
  )
}
