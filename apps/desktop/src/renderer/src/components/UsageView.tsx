import { useEffect, useState } from 'react';
import type { UsageRecord } from '@molly/shared';
import { Activity, AlertCircle, Cpu, Zap } from 'lucide-react';

export function UsageView() {
  const [records, setRecords] = useState<UsageRecord[]>([]);
  const [summary, setSummary] = useState<{
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalErrors: number;
    rateLimitEvents: number;
    byProvider: Record<string, { requests: number; tokens: number; errors: number }>;
  } | null>(null);
  const [providerFilter, setProviderFilter] = useState('all');

  useEffect(() => {
    void window.molly.getUsageSummary().then(setSummary);
    void window.molly.listUsageRecords({ limit: 200 }).then(setRecords);
  }, []);

  const filtered = records.filter((r) => providerFilter === 'all' || r.providerId === providerFilter);

  return (
    <div className="h-full overflow-y-auto bg-[#1e1e22] p-6 pt-10 space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-white">Usage & Telemetry</h1>
        <p className="text-xs text-[#9898a6]">
          Molly-observed local request & token usage. Token counts do not represent monetary charges. Provider account
          quotas are shown separately where exposed by the provider.
        </p>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-white/10 bg-[#13131a] p-4">
            <div className="flex items-center gap-2 text-xs text-[#9898a6]">
              <Activity className="h-3.5 w-3.5 text-violet-400" /> Observed Requests
            </div>
            <div className="text-2xl font-semibold text-white mt-1">{summary.totalRequests}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#13131a] p-4">
            <div className="flex items-center gap-2 text-xs text-[#9898a6]">
              <Cpu className="h-3.5 w-3.5 text-violet-400" /> Total Tokens
            </div>
            <div className="text-2xl font-semibold text-white mt-1">
              {(summary.totalInputTokens + summary.totalOutputTokens).toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#13131a] p-4">
            <div className="flex items-center gap-2 text-xs text-[#9898a6]">
              <Zap className="h-3.5 w-3.5 text-amber-400" /> Rate-Limit Events
            </div>
            <div className="text-2xl font-semibold text-white mt-1">{summary.rateLimitEvents}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#13131a] p-4">
            <div className="flex items-center gap-2 text-xs text-[#9898a6]">
              <AlertCircle className="h-3.5 w-3.5 text-rose-400" /> Errors
            </div>
            <div className="text-2xl font-semibold text-white mt-1">{summary.totalErrors}</div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-white/10 bg-[#13131a] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Request Log</h3>
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#0c0c10] px-2.5 py-1.5 text-xs text-white"
          >
            <option value="all">All Providers</option>
            {Object.keys(summary?.byProvider ?? {}).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[11px] text-[#9898a6]">
              <tr>
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">Provider</th>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Input</th>
                <th className="py-2 pr-3">Output</th>
                <th className="py-2 pr-3">Latency</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3 text-[#9898a6]">{new Date(r.createdAt).toLocaleTimeString()}</td>
                  <td className="py-2 pr-3 text-white">{r.providerId}</td>
                  <td className="py-2 pr-3 text-[#9898a6]">{r.modelId}</td>
                  <td className="py-2 pr-3 text-[#9898a6]">{r.inputTokens}</td>
                  <td className="py-2 pr-3 text-[#9898a6]">{r.outputTokens}</td>
                  <td className="py-2 pr-3 text-[#9898a6]">{r.latencyMs}ms</td>
                  <td className="py-2">
                    <span
                      className={
                        r.status === 'success'
                          ? 'text-emerald-400'
                          : r.status === 'rate_limited'
                          ? 'text-amber-400'
                          : 'text-rose-400'
                      }
                    >
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[#9898a6]">
                    No usage records recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
