// Hiển thị câu trả lời của Trợ lý MIG: chữ, bảng, biểu đồ (Recharts), ảnh (qua openChatFile), thẻ hồ sơ.
import React, { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ImageIcon } from 'lucide-react';
import type { AiBlock } from '../../chat/types';
import { chartRows, validAiBlocks } from '../../chat/records';
import { openChatFile } from '../../chat/files';
import { RecordCard } from './RecordCard';

const SERIES_COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#dc2626', '#0891b2'];

function ChartBlock({ block }: { block: Extract<AiBlock, { type: 'chart' }> }) {
  const { rows, keys } = chartRows(block);
  const fmt = (v: unknown) => (typeof v === 'number' ? v.toLocaleString('vi-VN') : String(v));
  return (
    <figure className="rounded-xl border border-slate-200 bg-white p-3">
      {block.title && <figcaption className="text-sm font-bold text-slate-800 mb-2">{block.title}</figcaption>}
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {block.chart === 'line' ? (
            <LineChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} tickFormatter={fmt} width={64} />
              <Tooltip formatter={fmt} />
              {keys.length > 1 && <Legend />}
              {keys.map((k, i) => (
                <Line key={k.key} type="monotone" dataKey={k.key} name={k.name} stroke={SERIES_COLORS[i % SERIES_COLORS.length]} strokeWidth={2} dot={false} />
              ))}
            </LineChart>
          ) : (
            <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} tickFormatter={fmt} width={64} />
              <Tooltip formatter={fmt} />
              {keys.length > 1 && <Legend />}
              {keys.map((k, i) => (
                <Bar key={k.key} dataKey={k.key} name={k.name} fill={SERIES_COLORS[i % SERIES_COLORS.length]} radius={[4, 4, 0, 0]} />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

function TableBlock({ block }: { block: Extract<AiBlock, { type: 'table' }> }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50">
          <tr>
            {block.columns.map((c, i) => (
              <th key={i} className="px-3 py-2 text-left font-bold text-slate-700 whitespace-nowrap">{String(c)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.slice(0, 200).map((row, ri) => (
            <tr key={ri} className="border-t border-slate-100">
              {(Array.isArray(row) ? row : []).map((cell, ci) => (
                <td key={ci} className={`px-3 py-1.5 text-slate-800 ${typeof cell === 'number' ? 'text-right font-mono' : ''}`}>
                  {typeof cell === 'number' ? cell.toLocaleString('vi-VN') : String(cell ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ImageBlock({ block }: { block: Extract<AiBlock, { type: 'image' }> }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (url) {
    return (
      <figure>
        <img src={url} alt={block.caption || 'Ảnh trong hồ sơ'} className="max-h-72 rounded-xl border border-slate-200" />
        {block.caption && <figcaption className="text-xs text-slate-500 mt-1">{block.caption}</figcaption>}
      </figure>
    );
  }
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 flex items-center gap-3">
      <ImageIcon className="w-6 h-6 text-slate-400 shrink-0" aria-hidden />
      <div className="flex-1 min-w-0">
        <div className="text-sm text-slate-700">{block.caption || 'Ảnh trong hồ sơ'}</div>
        {error && <div className="text-xs text-red-600 mt-0.5">{error}</div>}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            setUrl(await openChatFile(block.path));
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Không mở được ảnh.');
          } finally {
            setBusy(false);
          }
        }}
        className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
      >
        {busy ? 'Đang mở…' : 'Xem ảnh'}
      </button>
    </div>
  );
}

export function AiBlocks({ blocks, onOpenRecord }: { blocks: unknown; onOpenRecord?: (r: { collection: string; id: string; label: string }) => void }) {
  const list = validAiBlocks(blocks);
  if (!list.length) return null;
  return (
    <div className="space-y-2 w-full">
      {list.map((block, i) => {
        switch (block.type) {
          case 'text':
            return <p key={i} className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{block.text}</p>;
          case 'table':
            return <TableBlock key={i} block={block} />;
          case 'chart':
            return <ChartBlock key={i} block={block} />;
          case 'image':
            return <ImageBlock key={i} block={block} />;
          case 'record':
            return <RecordCard key={i} record={block} onOpenRecord={onOpenRecord} />;
          default:
            return null;
        }
      })}
    </div>
  );
}
