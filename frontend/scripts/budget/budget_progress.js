import { money, percent } from '../shared/formatters.js';

export function BudgetProgress({ limit, spent }) {
  if (limit == null) return <p id="budget-empty" className="muted">Set a monthly limit to see how much you have left to spend.</p>;
  const share = spent / limit;
  const balance = money.format(Math.abs(limit - spent) / 100);
  return <div id="budget-progress" data-state={share > 1 ? 'over' : share > .75 ? 'near' : 'within'}>
    <div className="row budget-figures">
      <p id="budget-spent" className="amount"><strong>{money.format(spent / 100)}</strong> of {money.format(limit / 100)}</p>
      <span id="budget-share" className="amount muted">{percent.format(share)}</span>
    </div>
    <progress id="budget-meter" aria-label="Share of monthly budget spent"
      aria-valuetext={percent.format(share) + ' of budget spent'} max="100" value={Math.min(100, share * 100)} />
    <p id="budget-balance" className="amount">{balance}{spent > limit ? ' over budget' : ' left this month'}</p>
  </div>;
}
