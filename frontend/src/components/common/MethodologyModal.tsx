import { useMemo } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { Alert, Modal, Space, Tabs, Typography, theme } from 'antd'
import { Trans, useTranslation } from 'react-i18next'
import {
  ThunderboltOutlined,
  AimOutlined,
  CompassOutlined,
  ExportOutlined,
  ShoppingOutlined,
  BulbOutlined,
} from '@ant-design/icons'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { EngineRoutingDiagram, ParetoDiagram, TreePruningDiagram, TrueErgoDiagram } from '../methodology/MethodologyDiagrams'
import { WIKI_TERMS, wikipediaUrl } from '../methodology/wikipedia'
import type { WikiTerm } from '../methodology/wikipedia'
import { Section } from './Section'

const { Link, Paragraph, Text, Title } = Typography
const { useToken } = theme

function MathBlock({ math }: { math: string }) {
  const { token } = useToken()
  const html = useMemo(() => katex.renderToString(math, { displayMode: true, throwOnError: false }), [math])
  return (
    <div
      style={{
        background: token.colorFillQuaternary,
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadiusSM,
        padding: '2px 12px',
        margin: '10px 0',
        overflowX: 'auto',
        overflowY: 'hidden',
        color: token.colorText,
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

function WikiLink({ term, children }: { term: WikiTerm; children?: ReactNode }) {
  const { i18n } = useTranslation()
  const { token } = useToken()
  return (
    <Link href={wikipediaUrl(term, i18n.resolvedLanguage ?? 'en')} target="_blank" rel="noopener noreferrer" style={{ color: token.colorPrimary }}>
      {children}
      <ExportOutlined aria-hidden style={{ fontSize: '0.75em', marginInlineStart: 3 }} />
    </Link>
  )
}

const WIKI_LINKS = Object.fromEntries(WIKI_TERMS.map(term => [term, <WikiLink key={term} term={term} />])) as Record<WikiTerm, ReactElement>

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul style={{ paddingInlineStart: 20, margin: '0 0 1em' }}>
      {items.map((item, i) => <li key={i} style={{ marginBottom: 4 }}>{item}</li>)}
    </ul>
  )
}

interface Topic {
  title: string
  body: ReactNode
}

function Topics({ topics, numbered = false }: { topics: Topic[]; numbered?: boolean }) {
  return (
    <div className="methodology-topics">
      {topics.map(({ title, body }, i) => (
        <Section key={title} label={<Title level={5} style={{ margin: 0 }}>{numbered ? `${i + 1}. ${title}` : title}</Title>}>
          {body}
        </Section>
      ))}
    </div>
  )
}

interface MethodologyModalProps {
  open: boolean
  onClose: () => void
}

export function MethodologyModal({ open, onClose }: MethodologyModalProps) {
  const { t } = useTranslation()
  const { token } = useToken()

  const controlNames = {
    optimize: t('tabs.optimize'),
    explore: t('tabs.explore'),
    gunsmith: t('tabs.gunsmith'),
    precise: t('sidebar.precise'),
    fast: t('sidebar.fast'),
    details: t('results.details'),
    openIn: t('explore.open_in_optimize'),
    refresh: t('ui.refresh_data'),
    pvp: t('ui.pvp'),
    season: t('ui.pvp_season'),
    pve: t('ui.pve'),
  }
  const text = (key: string): string => t(`methodology.${key}`, controlNames)
  const para = (key: string) => <Paragraph>{text(key)}</Paragraph>
  const linkedPara = (key: string) => <Paragraph><Trans i18nKey={`methodology.${key}`} values={controlNames} components={WIKI_LINKS} /></Paragraph>

  const mechanics: Topic[] = [
    { title: text('ergo_title'), body: para('ergo_desc') },
    {
      title: text('true_ergo_title'),
      body: (
        <>
          {para('true_ergo_desc_1')}
          <MathBlock math="W(1-E/100) > 3 \iff \text{Overswing}" />
          {para('true_ergo_desc_2')}
          <MathBlock math="\text{TED} = E - \max(0, 100 - 300/W)" />
          <Bullets
            items={[
              <Text type="success" strong>{text('ted_positive')}</Text>,
              <Text type="danger" strong>{text('ted_negative')}</Text>,
            ]}
          />
          <TrueErgoDiagram />
          <Text>{text('true_ergo_light_label')}</Text>
          <MathBlock math="W \leq 3\text{ kg} \implies \text{TED} = E" />
          {para('true_ergo_scope')}
        </>
      ),
    },
    {
      title: text('equip_penalty_title'),
      body: (
        <>
          {para('equip_penalty_desc_1')}
          <MathBlock math="\begin{gathered} E_0 = \operatorname{clamp}(\text{Ergo}_{\text{raw}}, 0, 100) \\ E = \operatorname{clamp}(E_0(1+b), 0, 100) \end{gathered}" />
          {para('equip_penalty_desc_2')}
        </>
      ),
    },
    {
      title: text('moa_title'),
      body: (
        <>
          {para('moa_desc')}
          <MathBlock math="\text{MOA} = \text{COI} \cdot \left(1 - \frac{\sum \text{acc}}{100}\right) \cdot \frac{100}{2.9089}" />
          {para('moa_barrel_note')}
        </>
      ),
    },
    { title: text('moa_provisional_title'), body: para('moa_provisional_desc') },
    { title: text('moa_floor_title'), body: para('moa_floor_desc') },
  ]

  const algorithms: Topic[] = [
    {
      title: text('engines_title'),
      body: (
        <>
          {linkedPara('engines_desc')}
          <EngineRoutingDiagram />
          <Text>{text('engines_milp_intro')}</Text>
          <Bullets items={[text('engines_milp_limits'), text('engines_milp_recoil'), text('engines_milp_copies'), text('engines_milp_fuse')]} />
          {para('engines_badge')}
        </>
      ),
    },
    { title: text('dp_title'), body: <>{para('dp_desc')}<TreePruningDiagram />{para('dp_proof')}</> },
    { title: text('mip_title'), body: <>{linkedPara('mip_desc')}{para('mip_proof')}</> },
    { title: text('explore_title'), body: <>{linkedPara('explore_frontier')}<ParetoDiagram />{para('explore_desc')}{para('explore_limits')}</> },
    {
      title: text('sweet_spot_title'),
      body: (
        <>
          <Alert type="info" showIcon title={text('sweet_spot_alert_title')} description={text('sweet_spot_alert_desc')} style={{ marginBottom: 12 }} />
          {para('sweet_spot_how')}
          <MathBlock math="\begin{gathered} \min \Bigl( \max_i \lambda_i g_i + \rho \sum_i \lambda_i g_i \Bigr) \\ i \in \{E,R,P\} \end{gathered}" />
          {para('sweet_spot_contour')}
        </>
      ),
    },
    {
      title: text('precision_title'),
      body: <>{para('precision_intro')}<Bullets items={[text('precision_fast'), text('precision_precise'), text('precision_auto')]} /></>,
    },
    {
      title: text('status_title'),
      body: <>{para('status_intro')}<Bullets items={[text('status_certified'), text('status_approximate'), text('status_feasible'), text('status_incomplete')]} /></>,
    },
    { title: text('recovery_title'), body: para('recovery_desc') },
    { title: controlNames.gunsmith, body: para('gunsmith_desc') },
  ]

  const priceSource = (source: 'flea' | 'trader' | 'barter') => <><Text strong>{text(`${source}_label`)}</Text> {text(`${source}_desc`)}</>
  const economy: Topic[] = [
    { title: text('data_source_title'), body: <>{para('data_source_desc')}<Bullets items={[priceSource('flea'), priceSource('trader'), priceSource('barter')]} /></> },
    { title: text('presets_title'), body: para('presets_desc') },
    { title: text('cache_title'), body: para('cache_desc') },
  ]

  const glossary: Topic[] = [
    { title: 'DP / MILP', body: para('glossary_engine_desc') },
    ...['ted', 'moa', 'tch', 'forge', 'precision', 'status'].map(term => ({ title: text(`glossary_${term}_title`), body: para(`glossary_${term}_desc`) })),
  ]

  const tabs = [
    { key: 'mechanics', icon: <AimOutlined />, children: <Topics numbered topics={mechanics} /> },
    { key: 'algorithms', icon: <ThunderboltOutlined />, children: <Topics numbered topics={algorithms} /> },
    { key: 'data', icon: <ShoppingOutlined />, children: <Topics numbered topics={economy} /> },
    { key: 'glossary', icon: <CompassOutlined />, children: <Topics topics={glossary} /> },
  ]

  return (
    <Modal
      title={
        <Space size={8}>
          <BulbOutlined style={{ color: token.colorPrimary }} />
          <span>{text('title')}</span>
        </Space>
      }
      open={open}
      onCancel={onClose}
      footer={null}
      width="min(94vw, 880px)"
      styles={{ body: { maxHeight: '76vh', overflowY: 'auto' } }}
    >
      <Tabs defaultActiveKey="mechanics" items={tabs.map(tab => ({ ...tab, label: text(`tab_${tab.key}`) }))} />
    </Modal>
  )
}
