import Icon from '@ant-design/icons'

const Globe = () => (
  <svg viewBox="64 64 896 896" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={70}>
    <circle cx={512} cy={512} r={370} />
    <ellipse cx={512} cy={512} rx={160} ry={370} />
    <path d="M142 512h740" />
  </svg>
)

/** antd's GlobalOutlined fills its whole box and packs in more lines, so it looks larger and heavier than the reload and moon icons beside it. */
export const GlobeIcon = () => <Icon component={Globe} />
