import { useMemo, useState } from 'react';
import { FLOW_REGISTRY, type NetworkDomain } from '@hopproof/core';

type DomainFilter = 'all' | NetworkDomain;

const FILTER_OPTIONS: { value: DomainFilter; label: string }[] = [
  { value: 'all', label: 'All flows (11)' },
  { value: 'bsc-testnet', label: 'BSC Testnet' },
  { value: 'opbnb-testnet', label: 'opBNB Testnet' },
  { value: 'greenfield-testnet', label: 'Greenfield' },
  { value: 'verification', label: 'Echo IP' },
  { value: 'policy-trap', label: 'Policy trap' }
];

export function PolicyMatrixSection() {
  const [filter, setFilter] = useState<DomainFilter>('all');

  const visibleFlows = useMemo(() => {
    if (filter === 'all') return FLOW_REGISTRY;
    return FLOW_REGISTRY.filter((f) => f.domain === filter);
  }, [filter]);

  return (
    <section
      id="policy"
      className="section-block section-fill"
      aria-labelledby="policy-h1"
    >
      <div className="section-head">
        <div>
          <h1 id="policy-h1" className="panel-title">
            Traffic routing policy matrix
          </h1>
          <p className="section-desc">
            Every outbound RPC, Greenfield metadata, and Echo IP flow is explicitly
            classified. Unregistered endpoints and silent clearnet fallbacks are
            hard-blocked by the Fail-Closed Guard.
          </p>
        </div>

        <div
          className="segmented"
          role="radiogroup"
          aria-label="Filter flows by network domain"
        >
          {FILTER_OPTIONS.map((opt) => (
            <label key={opt.value}>
              <input
                type="radio"
                name="domain-filter"
                value={opt.value}
                checked={filter === opt.value}
                onChange={() => setFilter(opt.value)}
              />
              {opt.label}
            </label>
          ))}
        </div>
      </div>

      <div
        className="table-wrapper table-wrapper-fill"
        tabIndex={0}
        role="region"
        aria-labelledby="flow-matrix-caption"
      >
        <table className="data-table">
          <caption id="flow-matrix-caption">
            HopProof classified network flows and routing policies
          </caption>
          <colgroup>
            <col className="col-flow" />
            <col className="col-network" />
            <col className="col-op" />
            <col className="col-policy" />
            <col className="col-sensitivity" />
            <col className="col-endpoint" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Flow ID</th>
              <th scope="col">Network</th>
              <th scope="col">Operation</th>
              <th scope="col">Route policy</th>
              <th scope="col">Sensitivity</th>
              <th scope="col">Endpoint &amp; exception rationale</th>
            </tr>
          </thead>
          <tbody>
            {visibleFlows.map((flow) => {
              const policyClass =
                flow.policy === 'MIXNET_REQUIRED'
                  ? 'status-ok'
                  : flow.policy === 'BLOCKED_BY_POLICY'
                    ? 'status-danger'
                    : 'status-warn';
              return (
                <tr key={flow.id}>
                  <th scope="row" className="mono flow-id-cell">
                    {flow.id}
                  </th>
                  <td data-label="Network" className="mono network-cell">
                    {flow.domain}
                  </td>
                  <td data-label="Operation" className="mono op-cell">
                    {flow.rpcMethod
                      ? `${flow.method} ${flow.rpcMethod}`
                      : flow.method}
                  </td>
                  <td data-label="Route policy" className="policy-cell">
                    <span
                      className={`status-cell ${policyClass}`}
                      data-policy={flow.policy}
                    >
                      {flow.policy}
                    </span>
                  </td>
                  <td data-label="Sensitivity">{flow.sensitivity}</td>
                  <td data-label="Endpoint & exception" className="endpoint-rationale-cell">
                    <div className="mono endpoint-cell" title={flow.endpoint}>
                      {flow.endpoint}
                    </div>
                    <div className="metric-sub rationale-text">
                      {flow.exceptionReason}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
