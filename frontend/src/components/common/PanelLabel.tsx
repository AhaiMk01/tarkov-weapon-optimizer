import { Typography } from 'antd'

export function PanelLabel({ title, summary = [] }: { title: string; summary?: string[] }) {
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8, userSelect: 'none' }}>
      <span style={{ fontWeight: 600 }}>{title}</span>
      {summary.length > 0 && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{summary.join(' · ')}</Typography.Text>}
    </span>
  )
}
