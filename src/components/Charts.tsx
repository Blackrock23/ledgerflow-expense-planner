import React, { useState } from 'react';
import type { CategoryBreakdownItem, CurrencyCode } from '../types';
import { formatMoney } from '../utils/analytics';

interface CumulativeSpendChartProps {
  data: { day: number; current: number; prior: number }[];
  currency: CurrencyCode;
}

export const CumulativeSpendChart: React.FC<CumulativeSpendChartProps> = ({ data, currency }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 640;
  const height = 220;
  const padLeft = 56;
  const padRight = 28;
  const padTop = 16;
  const padBottom = 28;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxVal = Math.max(
    1000,
    ...data.map((d) => Math.max(d.current, d.prior))
  );

  const xFor = (idx: number) => padLeft + (idx / Math.max(1, data.length - 1)) * innerW;
  const yFor = (val: number) => padTop + innerH - (val / maxVal) * innerH;

  const currentPath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.current).toFixed(1)}`)
    .join(' ');

  const currentArea = `${currentPath} L ${xFor(data.length - 1).toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

  const priorPath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.prior).toFixed(1)}`)
    .join(' ');

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="svg-chart"
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="30-day cumulative spending comparison chart"
      >
        <defs>
          <linearGradient id="curAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0E7C5B" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0E7C5B" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((t) => {
          const val = maxVal * t;
          const y = yFor(val);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#EAE7DF"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="chart-axis-text"
              >
                {formatMoney(val, currency, true)}
              </text>
            </g>
          );
        })}

        {[0, 9, 19, 29].map((idx) => (
          <text
            key={idx}
            x={xFor(idx)}
            y={height - 6}
            textAnchor="middle"
            className="chart-axis-text"
          >
            Day {idx + 1}
          </text>
        ))}

        <path d={currentArea} fill="url(#curAreaGrad)" />
        <path
          d={priorPath}
          fill="none"
          stroke="#9CA3AF"
          strokeWidth="2"
          strokeDasharray="5 4"
        />
        <path
          d={currentPath}
          fill="none"
          stroke="#0E7C5B"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {hoverIdx !== null && hovered && (
          <g>
            <line
              x1={xFor(hoverIdx)}
              y1={padTop}
              x2={xFor(hoverIdx)}
              y2={padTop + innerH}
              stroke="#14181F"
              strokeWidth="1"
              strokeDasharray="2 2"
              opacity="0.35"
            />
            <circle
              cx={xFor(hoverIdx)}
              cy={yFor(hovered.prior)}
              r="4"
              fill="#FFFFFF"
              stroke="#6B7280"
              strokeWidth="2"
            />
            <circle
              cx={xFor(hoverIdx)}
              cy={yFor(hovered.current)}
              r="5"
              fill="#0E7C5B"
              stroke="#FFFFFF"
              strokeWidth="2"
            />
          </g>
        )}

        {data.map((_, i) => (
          <rect
            key={i}
            x={xFor(i) - innerW / data.length / 2}
            y={padTop}
            width={innerW / data.length}
            height={innerH}
            fill="transparent"
            onMouseEnter={() => setHoverIdx(i)}
          />
        ))}
      </svg>

      <div className="chart-footer">
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-dot legend-dot--current" /> Current 30 Days
          </span>
          <span className="legend-item">
            <span className="legend-dot legend-dot--prior" /> Prior 30 Days
          </span>
        </div>
        {hovered ? (
          <div className="chart-hover-readout mono">
            Day {hovered.day}: <strong>{formatMoney(hovered.current, currency)}</strong> vs{' '}
            {formatMoney(hovered.prior, currency)}
          </div>
        ) : (
          <div className="chart-hover-readout muted">Hover chart to compare daily pace</div>
        )}
      </div>
    </div>
  );
};

interface CategoryDonutProps {
  items: CategoryBreakdownItem[];
  totalExpense: number;
  currency: CurrencyCode;
}

export const CategoryDonut: React.FC<CategoryDonutProps> = ({
  items,
  totalExpense,
  currency,
}) => {
  const [activeId, setActiveId] = useState<string | null>(null);
  const size = 180;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePercent = 0;
  const activeItem = items.find((i) => i.category.id === activeId) ?? null;

  return (
    <div className="donut-container">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="donut-svg">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#F0EEE8"
          strokeWidth={strokeWidth}
        />
        {items.map((item) => {
          const pct = totalExpense > 0 ? item.windowTotal / totalExpense : 0;
          const dash = pct * circumference;
          const offset = -cumulativePercent * circumference;
          cumulativePercent += pct;
          const isHovered = activeId === item.category.id;

          return (
            <circle
              key={item.category.id}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={item.category.color}
              strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              style={{ transition: 'stroke-width 0.15s ease', cursor: 'pointer' }}
              onMouseEnter={() => setActiveId(item.category.id)}
              onMouseLeave={() => setActiveId(null)}
            />
          );
        })}
        <text
          x="50%"
          y="46%"
          textAnchor="middle"
          className="donut-center-label"
        >
          {activeItem ? activeItem.category.shortLabel : 'Total Spend'}
        </text>
        <text
          x="50%"
          y="60%"
          textAnchor="middle"
          className="donut-center-value mono"
        >
          {formatMoney(activeItem ? activeItem.windowTotal : totalExpense, currency, true)}
        </text>
      </svg>
    </div>
  );
};
