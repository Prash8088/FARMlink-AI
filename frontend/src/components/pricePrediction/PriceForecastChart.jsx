import React, { useState, useMemo } from 'react';
import { formatCurrency } from '../../utils/formatters';

/**
 * SVG Price Visualization clearly distinguishing observed historical AGMARKNET weekly
 * modal prices (solid emerald line) from the single ML forecast point & 80% error band
 * (dashed amber connector + shaded interval bar). Never fabricates intermediate future points.
 */
export const PriceForecastChart = ({ history = [], prediction = null, height = 300 }) => {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const chartData = useMemo(() => {
    if (!history || history.length === 0) return null;

    const histPoints = history.map((h) => ({
      date: h.date,
      price: Number(h.modalPrice),
      minPrice: h.minPrice != null ? Number(h.minPrice) : null,
      maxPrice: h.maxPrice != null ? Number(h.maxPrice) : null,
      obsCount: h.observationCount,
      reviewFlag: h.reviewFlagCount > 0,
      isForecast: false
    }));

    const values = histPoints.map((p) => p.price);
    if (prediction) {
      values.push(Number(prediction.predictedPrice));
      if (prediction.lowerEstimate != null) values.push(Number(prediction.lowerEstimate));
      if (prediction.upperEstimate != null) values.push(Number(prediction.upperEstimate));
    }

    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const pad = Math.max((rawMax - rawMin) * 0.12, 50);
    const minY = Math.max(0, Math.floor((rawMin - pad) / 50) * 50);
    const maxY = Math.ceil((rawMax + pad) / 50) * 50;

    return { histPoints, minY, maxY: maxY <= minY ? minY + 100 : maxY };
  }, [history, prediction]);

  if (!chartData) {
    return (
      <div className="h-64 flex items-center justify-center bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-400">
        No historical price observations available for charting.
      </div>
    );
  }

  const width = 760;
  const margin = { top: 20, right: 95, bottom: 38, left: 64 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const { histPoints, minY, maxY } = chartData;
  const totalSlots = histPoints.length + (prediction ? 1 : 0);

  const xScale = (idx) => {
    if (totalSlots <= 1) return margin.left + innerW / 2;
    return margin.left + (idx / (totalSlots - 1)) * innerW;
  };

  const yScale = (val) => {
    const ratio = (val - minY) / (maxY - minY);
    return margin.top + innerH - ratio * innerH;
  };

  const histPath = histPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(pt.price).toFixed(1)}`)
    .join(' ');

  const areaPath = `${histPath} L ${xScale(histPoints.length - 1).toFixed(1)} ${(margin.top + innerH).toFixed(1)} L ${xScale(0).toFixed(1)} ${(margin.top + innerH).toFixed(1)} Z`;

  const lastHistX = xScale(histPoints.length - 1);
  const lastHistY = yScale(histPoints[histPoints.length - 1].price);
  const predX = prediction ? xScale(histPoints.length) : null;
  const predY = prediction ? yScale(prediction.predictedPrice) : null;
  const lowY = prediction?.lowerEstimate != null ? yScale(prediction.lowerEstimate) : null;
  const highY = prediction?.upperEstimate != null ? yScale(prediction.upperEstimate) : null;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(minY + t * (maxY - minY)));
  const xTickIndices = [
    0,
    Math.floor((histPoints.length - 1) / 3),
    Math.floor(((histPoints.length - 1) * 2) / 3),
    histPoints.length - 1
  ].filter((v, idx, arr) => arr.indexOf(v) === idx);

  const activePoint =
    hoveredIdx !== null
      ? hoveredIdx === histPoints.length && prediction
        ? {
            label: `Forecast (+~${prediction.expectedObservationGapDays}d)`,
            price: prediction.predictedPrice,
            range:
              prediction.lowerEstimate != null
                ? `${formatCurrency(prediction.lowerEstimate)} – ${formatCurrency(prediction.upperEstimate)}`
                : null,
            isForecast: true
          }
        : histPoints[hoveredIdx]
          ? {
              label: `Week of ${histPoints[hoveredIdx].date}`,
              price: histPoints[hoveredIdx].price,
              obsCount: histPoints[hoveredIdx].obsCount,
              reviewFlag: histPoints[hoveredIdx].reviewFlag,
              isForecast: false
            }
          : null
      : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <span className="w-3 h-0.5 bg-emerald-600 inline-block" />
            Historical Modal Price ({histPoints.length} obs)
          </span>
          {prediction && (
            <>
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-500 inline-block" />
                ML Point Estimate
              </span>
              {prediction.lowerEstimate != null && (
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-200/70 border border-amber-400 inline-block" />
                  80% Empirical Uncertainty Range
                </span>
              )}
            </>
          )}
        </div>
        {activePoint && (
          <div className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-medium">
            {activePoint.label}: <strong>{formatCurrency(activePoint.price)}</strong>
            {activePoint.range ? ` (Range: ${activePoint.range})` : ''}
            {activePoint.obsCount ? ` • ${activePoint.obsCount} daily reports` : ''}
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[520px] select-none"
          role="img"
          aria-label="Historical and predicted crop modal price chart"
        >
          <defs>
            <linearGradient id="histAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid & Y Axis */}
          {yTicks.map((tick) => {
            const y = yScale(tick);
            return (
              <g key={tick}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={width - margin.right}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="3 3"
                />
                <text
                  x={margin.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-medium"
                >
                  ₹{tick.toLocaleString('en-IN')}
                </text>
              </g>
            );
          })}

          {/* Shaded Historical Area & Line */}
          <path d={areaPath} fill="url(#histAreaGrad)" />
          <path d={histPath} fill="none" stroke="#059669" strokeWidth="2.4" strokeLinejoin="round" />

          {/* Forecast Zone Separator & Projection */}
          {prediction && predX !== null && predY !== null && (
            <g>
              <line
                x1={(lastHistX + predX) / 2}
                y1={margin.top}
                x2={(lastHistX + predX) / 2}
                y2={margin.top + innerH}
                stroke="#cbd5e1"
                strokeDasharray="4 4"
              />
              {lowY !== null && highY !== null && (
                <>
                  <polygon
                    points={`${lastHistX},${lastHistY} ${predX},${highY} ${predX},${lowY}`}
                    fill="#f59e0b"
                    fillOpacity="0.14"
                  />
                  <line
                    x1={predX}
                    y1={highY}
                    x2={predX}
                    y2={lowY}
                    stroke="#d97706"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <line x1={predX - 7} y1={highY} x2={predX + 7} y2={highY} stroke="#d97706" strokeWidth="2" />
                  <line x1={predX - 7} y1={lowY} x2={predX + 7} y2={lowY} stroke="#d97706" strokeWidth="2" />
                </>
              )}
              <line
                x1={lastHistX}
                y1={lastHistY}
                x2={predX}
                y2={predY}
                stroke="#d97706"
                strokeWidth="2.4"
                strokeDasharray="6 4"
              />
              <circle
                cx={predX}
                cy={predY}
                r="6"
                fill="#f59e0b"
                stroke="#ffffff"
                strokeWidth="2"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(histPoints.length)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
              <text
                x={predX + 10}
                y={predY + 4}
                className="fill-amber-800 text-[11px] font-bold"
              >
                ₹{Math.round(prediction.predictedPrice).toLocaleString('en-IN')}
              </text>
              <text
                x={predX}
                y={height - 12}
                textAnchor="middle"
                className="fill-amber-700 text-[10px] font-bold"
              >
                Model Est.
              </text>
            </g>
          )}

          {/* Interactive Historical Points */}
          {histPoints.map((pt, idx) => {
            const cx = xScale(idx);
            const cy = yScale(pt.price);
            const isLast = idx === histPoints.length - 1;
            const isHover = hoveredIdx === idx;
            return (
              <g key={pt.date}>
                {(isLast || isHover || pt.reviewFlag || histPoints.length <= 32) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHover ? 5.5 : pt.reviewFlag ? 4.5 : isLast ? 4.5 : 2.5}
                    fill={pt.reviewFlag ? '#ef4444' : '#059669'}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r="10"
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              </g>
            );
          })}

          {/* X Axis Date Labels */}
          {xTickIndices.map((idx) => (
            <text
              key={idx}
              x={xScale(idx)}
              y={height - 12}
              textAnchor="middle"
              className="fill-slate-500 text-[10px] font-medium"
            >
              {histPoints[idx].date.slice(0, 7)}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
};
