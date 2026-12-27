import React, { useMemo, useState } from 'react';
import { Network } from 'lucide-react';
import type { EnvPoolStatus, StoragePool } from '../types/cloud';
import { getProviderMeta, ROUTING_RULE_LABELS } from '../utils/storageHubHelpers';
import { formatBytesBn, formatNumberBn } from '../utils/formatBn';

interface CloudTopologyMapProps {
  primaryQuotaBytes: number;
  primaryUsedBytes: number;
  primaryBackend: 'b2' | 'local';
  primaryBucketName?: string;
  pools: StoragePool[];
  envPools: EnvPoolStatus[];
  onSelectPool?: (pool: StoragePool) => void;
  onSelectEnvSlot?: (slot: EnvPoolStatus) => void;
  onAddPool?: () => void;
}

interface TopologyNode {
  id: string;
  label: string;
  subtitle: string;
  quotaBytes: number;
  color: string;
  status: 'live' | 'ready' | 'planned' | 'disabled' | 'slot';
  x: number;
  y: number;
  pool?: StoragePool;
  envSlot?: EnvPoolStatus;
}

export const CloudTopologyMap: React.FC<CloudTopologyMapProps> = ({
  primaryQuotaBytes,
  primaryUsedBytes,
  primaryBackend,
  primaryBucketName,
  pools,
  envPools,
  onSelectPool,
  onSelectEnvSlot,
  onAddPool,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const cx = 360;
  const cy = 195;

  const nodes = useMemo<TopologyNode[]>(() => {
    const envReady = new Set(envPools.filter((e) => e.configured).map((e) => e.prefix.toUpperCase()));
    const list: Array<Omit<TopologyNode, 'x' | 'y'>> = [
      {
        id: 'primary-b2',
        label: 'Backblaze B2 (মূল)',
        subtitle:
          primaryBackend === 'b2' && primaryBucketName
            ? primaryBucketName
            : `ব্যবহৃত ${formatBytesBn(primaryUsedBytes)}`,
        quotaBytes: primaryQuotaBytes,
        color: '#91A8FF',
        status: 'live',
      },
    ];

    for (const p of pools.slice(0, 7)) {
      const meta = getProviderMeta(p.provider);
      const isReady = p.envPrefix && envReady.has(p.envPrefix.toUpperCase());
      list.push({
        id: `pool-${p.id}`,
        label: p.name.length > 16 ? `${p.name.slice(0, 15)}…` : p.name,
        subtitle: ROUTING_RULE_LABELS[p.routingRule],
        quotaBytes: p.quotaBytes,
        color: meta.color,
        status: !p.enabled ? 'disabled' : isReady ? 'ready' : 'planned',
        pool: p,
      });
    }

    if (list.length < 5) {
      for (const ep of envPools) {
        if (list.length >= 6) break;
        const alreadyShown = pools.some((p) => p.envPrefix?.toUpperCase() === ep.prefix.toUpperCase());
        if (alreadyShown) continue;
        const meta = getProviderMeta(ep.provider);
        list.push({
          id: `env-${ep.prefix}`,
          label: ep.prefix,
          subtitle: ep.configured ? ep.bucketName || 'সার্ভার সংযুক্ত' : 'সংযোগ বাকি',
          quotaBytes: 10 * 1024 * 1024 * 1024,
          color: ep.configured ? '#62D6C5' : meta.color,
          status: ep.configured ? 'ready' : 'slot',
          envSlot: ep,
        });
      }
    }

    return list.map((item, idx) => {
      const angle = (idx / list.length) * Math.PI * 2 - Math.PI / 2;
      const rx = list.length <= 4 ? 225 : 245;
      const ry = list.length <= 4 ? 120 : 132;
      return {
        ...item,
        x: Math.round(cx + Math.cos(angle) * rx),
        y: Math.round(cy + Math.sin(angle) * ry),
      };
    });
  }, [primaryQuotaBytes, primaryUsedBytes, primaryBackend, primaryBucketName, pools, envPools]);

  const activeNode = nodes.find((n) => n.id === hoveredId) || null;
  const totalLiveBytes = useMemo(
    () =>
      nodes
        .filter((n) => n.status !== 'disabled' && n.status !== 'slot')
        .reduce((sum, n) => sum + n.quotaBytes, 0),
    [nodes]
  );

  return (
    <section className="rounded-2xl border border-[var(--mj-border)] bg-[var(--mj-surface)]/95 p-5 space-y-3.5 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Network className="w-4 h-4 text-[var(--mj-primary)]" />
            <span>ক্লাউড সংযোগ টপোলজি মানচিত্র</span>
          </h2>
          <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
            যেকোনো নোডে ক্লিক করে সম্পাদনা, কী নমুনা বা সেটআপ নির্দেশিকা দেখুন।
          </p>
        </div>
        <div className="text-xs tabular-nums text-[var(--mj-text-muted)]">
          মোট দৃশ্যমান ক্ষমতা:{' '}
          <span className="font-semibold text-[var(--mj-secondary)]">
            {formatBytesBn(totalLiveBytes)}
          </span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>{formatNumberBn(nodes.length)} টি নোড</span>
        </div>
      </div>

      <div className="relative rounded-xl border border-[var(--mj-border)]/70 bg-[var(--mj-bg)]/80 mj-canvas-texture overflow-hidden">
        <svg
          viewBox="0 0 720 390"
          className="w-full h-auto max-h-[370px] block select-none"
          role="img"
          aria-label="মেঘঝাঁপি মাল্টি-ক্লাউড টপোলজি ডায়াগ্রাম"
        >
          <defs>
            <radialGradient id="mjCoreGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#91A8FF" stopOpacity="0.34" />
              <stop offset="60%" stopColor="#62D6C5" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#91A8FF" stopOpacity="0" />
            </radialGradient>
          </defs>

          <ellipse
            cx={cx}
            cy={cy}
            rx={245}
            ry={132}
            fill="none"
            stroke="var(--mj-border)"
            strokeWidth="1"
            strokeDasharray="4 6"
            opacity="0.55"
          />
          <ellipse
            cx={cx}
            cy={cy}
            rx={140}
            ry={78}
            fill="none"
            stroke="var(--mj-border)"
            strokeWidth="1"
            opacity="0.28"
          />

          <circle cx={cx} cy={cy} r="96" fill="url(#mjCoreGlow)" />

          {nodes.map((n) => {
            const isActive = hoveredId === n.id;
            const isLive = n.status === 'live' || n.status === 'ready';
            const midX = (cx + n.x) / 2;
            const midY = (cy + n.y) / 2 - (n.x >= cx ? 12 : -12);
            const pathD = `M ${cx} ${cy} Q ${midX} ${midY} ${n.x} ${n.y}`;

            return (
              <path
                key={`edge-${n.id}`}
                d={pathD}
                fill="none"
                stroke={n.color}
                strokeWidth={isActive ? 2.8 : isLive ? 2 : 1.3}
                strokeOpacity={n.status === 'disabled' ? 0.2 : isActive ? 0.95 : isLive ? 0.65 : 0.35}
                className={isLive ? 'mj-constellation-edge' : undefined}
                strokeDasharray={isLive ? '6 6' : '3 6'}
              />
            );
          })}

          <g
            transform={`translate(${cx}, ${cy})`}
            className="cursor-pointer"
            onClick={() => onAddPool?.()}
          >
            <circle r="52" fill="var(--mj-elevated)" stroke="#91A8FF" strokeWidth="2.5" />
            <circle r="59" fill="none" stroke="#62D6C5" strokeWidth="1.2" opacity="0.45" className="mj-node-halo" />
            <text y="-6" textAnchor="middle" fill="var(--mj-text)" fontSize="14" fontWeight="700">
              মেঘঝাঁপি
            </text>
            <text y="12" textAnchor="middle" fill="var(--mj-secondary)" fontSize="10.5" fontWeight="500">
              কেন্দ্রীয় ভল্ট
            </text>
            <text y="26" textAnchor="middle" fill="var(--mj-text-muted)" fontSize="9.5">
              + পুল যোগ করুন
            </text>
          </g>

          {nodes.map((n) => {
            const isActive = hoveredId === n.id;
            const isDashed = n.status === 'slot' || n.status === 'disabled';
            const statusDotColor =
              n.status === 'live' || n.status === 'ready'
                ? '#62D6C5'
                : n.status === 'planned'
                  ? '#EBC77C'
                  : 'var(--mj-text-muted)';

            return (
              <g
                key={n.id}
                transform={`translate(${n.x}, ${n.y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(n.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => {
                  if (n.pool) onSelectPool?.(n.pool);
                  else if (n.envSlot) onSelectEnvSlot?.(n.envSlot);
                }}
              >
                <rect
                  x="-74"
                  y="-30"
                  width="148"
                  height="60"
                  rx="12"
                  fill="var(--mj-surface)"
                  stroke={n.color}
                  strokeWidth={isActive ? 2.4 : 1.4}
                  strokeDasharray={isDashed ? '4 4' : undefined}
                  opacity={n.status === 'disabled' ? 0.55 : 1}
                />
                <circle cx="-58" cy="-10" r="4.5" fill={statusDotColor} />
                <text x="-48" y="-6" fill="var(--mj-text)" fontSize="11.5" fontWeight="600">
                  {n.label}
                </text>
                <text x="-58" y="11" fill="var(--mj-text-muted)" fontSize="9.5">
                  {n.subtitle.length > 22 ? `${n.subtitle.slice(0, 21)}…` : n.subtitle}
                </text>
                <text x="62" y="19" textAnchor="end" fill={n.color} fontSize="10" fontWeight="700">
                  {n.status === 'slot' ? 'স্লট খালি' : formatBytesBn(n.quotaBytes)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mj-text-muted)]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#62D6C5]" />
            <span>সরাসরি সক্রিয়</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#EBC77C]" />
            <span>লিংক / পরিকল্পিত</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--mj-text-muted)]/60" />
            <span>সার্ভার স্লট খালি</span>
          </span>
        </div>
        {activeNode && (
          <span className="text-[var(--mj-text)] font-medium">
            {activeNode.label} · {activeNode.subtitle}
          </span>
        )}
      </div>
    </section>
  );
};
