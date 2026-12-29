import { useTranslation } from 'react-i18next'
import { Tag, Typography, Collapse, Table } from 'antd'
import { ChevronIcon } from '../icons'
import { TraderIcon, ItemRow, ItemNameCell } from '../ItemRow'
import type { OptimizeResponse, ItemDetail } from '../../api/client'
import { FocusTooltip } from './FocusTooltip'
import { RichTip } from './RichTip'
import { Stat } from './Stat'
import type { ManifestView } from './manifestView'

const { Text } = Typography

type Preset = NonNullable<OptimizeResponse['selected_preset']>

export function PresetTooltipContent({ preset }: { preset: Preset }) {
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
  retainedItems: ItemDetail[]
  /** Units the preset supplies (the sum of its component counts) against occurrences installed from it; the difference is stripped stock. */
  usage: { supplied: number; installed: number }
  viewMode: ManifestView
}

export function UsingPresetCard({ preset, retainedItems, usage, viewMode }: UsingPresetCardProps) {
  const { t } = useTranslation()
  // The naked receiver is the base that is not a factory preset; its id is the receiver's own.
  const isFactoryPreset = preset.id !== preset.receiver_id
  // The player's own receiver: nothing could be bought as a base, so it costs nothing and has no seller.
  const ownedReceiver = preset.acquisition.source === 'owned'
  const offer = { source: preset.source, traderLevel: preset.trader_level, barterRequirements: preset.barter_requirements }
  const summary = (
    <div className="preset-strip">
      {ownedReceiver ? (
        <div className="preset-offer">
          <FocusTooltip title={<RichTip>{t('ui.owned_receiver_tooltip')}</RichTip>}>
            <Tag tabIndex={0} style={{ cursor: 'help' }}>{t('ui.acq_owned')}</Tag>
          </FocusTooltip>
          <Text type="secondary" style={{ fontSize: 12 }}>{t('ui.owned_receiver', { name: preset.name })}</Text>
        </div>
      ) : (
        <>
          <TraderIcon {...offer} size={44} />
          <div className="preset-offer">
            <Tag>{isFactoryPreset ? t('ui.base_preset_used') : t('ui.naked_receiver')}</Tag>
            <TraderIcon {...offer} compact />
            <span className="preset-price"><Stat kind="price" value={preset.price} /></span>
          </div>
        </>
      )}
    </div>
  )
  if (!retainedItems.length) return <div className="build-strip band band-raised">{summary}</div>
  return (
    <div className="build-strip band-raised">
      <Collapse
        ghost
        className="section section-flush"
        collapsible="icon"
        expandIconPlacement="end"
        expandIcon={({ isActive }) => (
          <span title={t('ui.preset_usage_tooltip', usage)}>
            <span className="preset-kept">
              <span className="preset-kept-label">{t('ui.retained_from_preset_short')}</span>
              <span className="preset-kept-count">{usage.installed} / {usage.supplied}</span>
              <span className="preset-kept-bar" aria-hidden><span style={{ width: `${100 * usage.installed / usage.supplied}%` }} /></span>
              <ChevronIcon rotate={isActive ? 180 : 0} />
            </span>
          </span>
        )}
        items={[{
          key: 'retained',
          label: summary,
          children: (
            <div className="band-rows">
              {viewMode === 'table' ? (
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
