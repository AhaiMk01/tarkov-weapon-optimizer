import { Icon, type IconProps } from './Icon'

export const OptimizeIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={8} cy={8} r={5} />
    <path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3" />
    <circle cx={8} cy={8} r={1} fill="currentColor" stroke="none" />
  </Icon>
)

export const ExploreIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M2.5 2.25V12a1.5 1.5 0 0 0 1.5 1.5h9.75" />
    <path d="M5.75 10.25Q6 4.75 12.5 4.25" />
    <circle cx={5.75} cy={10.25} r={1.6} fill="currentColor" stroke="none" />
    <circle cx={12.5} cy={4.25} r={1.6} fill="currentColor" stroke="none" />
  </Icon>
)

export const GunsmithIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12.5 2.1 10.2 4.4v1.4h1.4l2.3-2.3A3.65 3.65 0 0 1 9 8.5l-4.4 4.4a1.06 1.06 0 0 1-1.5-1.5L7.5 7a3.65 3.65 0 0 1 5-4.9Z" />
  </Icon>
)

export const ReloadIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9l1.6 1.6" />
    <path d="M13.5 2.5v3.2h-3.2" />
  </Icon>
)

export const ResetIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9L2.5 5.7" />
    <path d="M2.5 2.5v3.2h3.2" />
  </Icon>
)

export const HistoryIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9L2.5 5.7" />
    <path d="M2.5 2.5v3.2h3.2" />
    <path d="M8 5.25V8l1.9 1.1" />
  </Icon>
)

export const LoadingIcon = (props: IconProps) => (
  <Icon spin {...props}>
    <path d="M8 2.25A5.75 5.75 0 1 1 2.25 8" />
  </Icon>
)

export const ChevronIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m4 6 4 4 4-4" />
  </Icon>
)

export const SearchIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={7} cy={7} r={4.5} />
    <path d="m10.4 10.4 3.1 3.1" />
  </Icon>
)

export const CloseIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Icon>
)

export const CheckIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m3.25 8.5 3 3 6.5-7" />
  </Icon>
)

export const PlusIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M8 3v10M3 8h10" />
  </Icon>
)

export const MinusIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3 8h10" />
  </Icon>
)

export const MenuIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
  </Icon>
)

export const GridIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x={2.5} y={2.5} width={4} height={4} rx={1} />
    <rect x={9.5} y={2.5} width={4} height={4} rx={1} />
    <rect x={2.5} y={9.5} width={4} height={4} rx={1} />
    <rect x={9.5} y={9.5} width={4} height={4} rx={1} />
  </Icon>
)

export const SwapIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M2.5 5.5h11l-3-3M13.5 10.5h-11l3 3" />
  </Icon>
)

export const CopyIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x={5.5} y={5.5} width={8} height={8} rx={1.5} />
    <path d="M10.5 2.5H4A1.5 1.5 0 0 0 2.5 4v6.5" />
  </Icon>
)

export const ExternalLinkIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M9.75 2.5h3.75v3.75M13.5 2.5l-6 6" />
    <path d="M12 9.5V12a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12V5.5A1.5 1.5 0 0 1 4 4h2.5" />
  </Icon>
)

export const ExpandAllIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x={2.5} y={2.5} width={11} height={11} rx={2} />
    <path d="M8 5.5v5M5.5 8h5" />
  </Icon>
)

export const CollapseAllIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x={2.5} y={2.5} width={11} height={11} rx={2} />
    <path d="M5.5 8h5" />
  </Icon>
)

export const LockIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x={3} y={7} width={10} height={6.5} rx={1.5} />
    <path d="M5.25 7V5a2.75 2.75 0 0 1 5.5 0v2" />
  </Icon>
)

export const UnlockIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x={3} y={7} width={10} height={6.5} rx={1.5} />
    <path d="M5.25 7V4.75a2.75 2.75 0 0 1 5.3-1" />
  </Icon>
)

export const BanIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={8} cy={8} r={5.75} />
    <path d="m3.95 3.95 8.1 8.1" />
  </Icon>
)

export const SuccessIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={8} cy={8} r={5.75} />
    <path d="m5.5 8.25 1.75 1.75 3.25-3.75" />
  </Icon>
)

export const InfoIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={8} cy={8} r={5.75} />
    <path d="M8 7.75V11" />
    <circle cx={8} cy={5.2} r={0.9} fill="currentColor" stroke="none" />
  </Icon>
)

export const WarningIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={8} cy={8} r={5.75} />
    <path d="M8 5v3.25" />
    <circle cx={8} cy={10.8} r={0.9} fill="currentColor" stroke="none" />
  </Icon>
)

export const ErrorIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={8} cy={8} r={5.75} />
    <path d="m6 6 4 4M10 6l-4 4" />
  </Icon>
)

export const HelpIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={8} cy={8} r={5.75} />
    <path d="M6.3 6.4a1.75 1.75 0 1 1 2.6 1.5c-.6.35-.9.6-.9 1.1" />
    <circle cx={8} cy={11.1} r={0.85} fill="currentColor" stroke="none" />
  </Icon>
)

export const GlobeIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={8} cy={8} r={5.75} />
    <ellipse cx={8} cy={8} rx={2.5} ry={5.75} />
    <path d="M2.25 8h11.5" />
  </Icon>
)

export const MoonIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M13.4 9.6A5.8 5.8 0 1 1 6.4 2.6a4.6 4.6 0 0 0 7 7Z" />
  </Icon>
)

export const SunIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle cx={8} cy={8} r={2.75} />
    <path d="M8 1.5v1M8 13.5v1M1.5 8h1M13.5 8h1M3.4 3.4l.7.7M11.9 11.9l.7.7M12.6 3.4l-.7.7M4.1 11.9l-.7.7" />
  </Icon>
)

export const CloudIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4.75 12.75a3 3 0 0 1-.25-6 4 4 0 0 1 7.6 1 2.55 2.55 0 0 1-.35 5Z" />
  </Icon>
)

export const DisplayIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x={2} y={2.75} width={12} height={8.25} rx={1.5} />
    <path d="M8 11v2.5M5.5 13.5h5" />
  </Icon>
)

export const BookIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M8 4.4C6.7 3.4 4.8 3 2.25 3v8.9c2.55 0 4.45.4 5.75 1.4 1.3-1 3.2-1.4 5.75-1.4V3C11.2 3 9.3 3.4 8 4.4Zm0 0v8.9" />
  </Icon>
)

export const GithubIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M6 13.9v-2.3c0-.7.2-1.1.6-1.5-2.2-.3-3.9-1.3-3.9-4.1 0-.9.3-1.7.9-2.3-.2-.7-.1-1.4.1-2 .8 0 1.6.4 2.3 1a8 8 0 0 1 4 0c.7-.6 1.5-1 2.3-1 .2.6.3 1.3.1 2 .6.6.9 1.4.9 2.3 0 2.8-1.7 3.8-3.9 4.1.4.4.6.8.6 1.5v2.3" />
    <path d="M6 12.4c-1.7.5-2.3-.6-3.4-1.2" />
  </Icon>
)

export const BulbIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M5.9 10.6a4.4 4.4 0 1 1 4.2 0c-.4.25-.6.65-.6 1.15h-3c0-.5-.2-.9-.6-1.15Z" />
    <path d="M6.75 14.25h2.5" />
  </Icon>
)

export const BagIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3.25 5.5h9.5l.75 8h-11Z" />
    <path d="M5.5 7.75v-3a2.5 2.5 0 0 1 5 0v3" />
  </Icon>
)

export const NutIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m8 1.9 5.3 3.05v6.1L8 14.1l-5.3-3.05v-6.1Z" />
    <circle cx={8} cy={8} r={2.25} />
  </Icon>
)

export const OfflineIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m7 4.5 1.35-1.35a3.18 3.18 0 0 1 4.5 4.5L11.5 9M9 11.5l-1.35 1.35a3.18 3.18 0 0 1-4.5-4.5L4.5 7" />
    <path d="m2.75 2.75 10.5 10.5" />
  </Icon>
)

export const BarterIcon = (props: IconProps) => (
  <Icon strokeWidth={1.75} {...props}>
    <path d="M12.5 6.5A4.8 4.8 0 0 0 4.2 4.8" />
    <path d="M12.8 3.6v3h-3" />
    <path d="M3.5 9.5a4.8 4.8 0 0 0 8.3 1.7" />
    <path d="M3.2 12.4v-3h3" />
  </Icon>
)
