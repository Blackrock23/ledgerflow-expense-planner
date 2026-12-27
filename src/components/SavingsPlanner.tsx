import React, { useMemo, useState } from 'react';
import type { CategoryId, CurrencyCode, SavingsGoal } from '../types';
import { buildSuggestedCuts, formatMoney, type AnalyticsSummary } from '../utils/analytics';

interface SavingsPlannerProps {
  analytics: AnalyticsSummary;
  currency: CurrencyCode;
  goals: SavingsGoal[];
  onAddGoal: (goal: Omit<SavingsGoal, 'id' | 'createdAt'>) => void;
  onAllocateToGoal: (goalId: string, amount: number) => void;
  onDeleteGoal: (goalId: string) => void;
}

export const SavingsPlanner: React.FC<SavingsPlannerProps> = ({
  analytics,
  currency,
  goals,
  onAddGoal,
  onAllocateToGoal,
  onDeleteGoal,
}) => {
  const [selectedGoalId, setSelectedGoalId] = useState<string>(goals[0]?.id ?? '');
  const [showNewForm, setShowNewForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newTarget, setNewTarget] = useState('50000');
  const [newSaved, setNewSaved] = useState('0');
  const [newMonths, setNewMonths] = useState('4');

  const [allocateInput, setAllocateInput] = useState('5000');

  const activeGoal = goals.find((g) => g.id === selectedGoalId) ?? goals[0] ?? null;

  const remainingToSave = activeGoal
    ? Math.max(0, activeGoal.targetAmount - activeGoal.savedAmount)
    : 0;
  const requiredMonthly = activeGoal
    ? remainingToSave / Math.max(1, activeGoal.targetMonths)
    : 0;
  const currentMonthlySurplus = Math.max(0, analytics.monthlyAvgSavings);
  const monthlyGap = Math.max(0, requiredMonthly - currentMonthlySurplus);

  const defaultCuts = useMemo(
    () => buildSuggestedCuts(analytics.categoryBreakdown, monthlyGap > 0 ? monthlyGap : requiredMonthly * 0.25),
    [analytics.categoryBreakdown, monthlyGap, requiredMonthly]
  );

  const [customCuts, setCustomCuts] = useState<Record<string, number>>({});

  const effectiveCuts = useMemo(() => {
    const merged: Record<string, number> = {};
    for (const item of analytics.categoryBreakdown) {
      const id = item.category.id;
      merged[id] = customCuts[id] ?? defaultCuts[id] ?? 0;
    }
    return merged;
  }, [analytics.categoryBreakdown, customCuts, defaultCuts]);

  const monthlySavedFromCuts = useMemo(() => {
    return analytics.categoryBreakdown.reduce((sum, item) => {
      const pct = effectiveCuts[item.category.id] ?? 0;
      return sum + (item.monthlyAverage * pct) / 100;
    }, 0);
  }, [analytics.categoryBreakdown, effectiveCuts]);

  const projectedMonthlySavings = currentMonthlySurplus + monthlySavedFromCuts;
  const baselineMonths =
    currentMonthlySurplus > 0 ? Math.ceil(remainingToSave / currentMonthlySurplus) : null;
  const plannedMonths =
    projectedMonthlySavings > 0 ? Math.ceil(remainingToSave / projectedMonthlySavings) : null;
  const monthsSaved =
    baselineMonths !== null && plannedMonths !== null
      ? Math.max(0, baselineMonths - plannedMonths)
      : 0;

  const handleCreateGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmount = Number(newTarget);
    const savedAmount = Number(newSaved) || 0;
    const targetMonths = Math.max(1, Number(newMonths) || 1);
    if (!newName.trim() || !Number.isFinite(targetAmount) || targetAmount <= 0) return;
    onAddGoal({
      name: newName.trim(),
      targetAmount,
      savedAmount,
      targetMonths,
    });
    setNewName('');
    setNewTarget('50000');
    setNewSaved('0');
    setNewMonths('4');
    setShowNewForm(false);
  };

  return (
    <div className="planner-grid">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Your Savings Goals</h2>
            <p className="card-subtitle">
              Select a goal to model a custom plan from your {analytics.window === '1m' ? '1-month' : '2-month'} spending.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowNewForm((v) => !v)}
          >
            {showNewForm ? 'Cancel' : '+ New Goal'}
          </button>
        </div>

        {showNewForm && (
          <form onSubmit={handleCreateGoal} className="goal-form">
            <div className="form-row">
              <label className="field">
                <span>Goal Name</span>
                <input
                  type="text"
                  placeholder="e.g., New Laptop or Emergency Fund"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>Target Amount</span>
                <input
                  type="number"
                  min="1"
                  value={newTarget}
                  onChange={(e) => setNewTarget(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>Already Saved</span>
                <input
                  type="number"
                  min="0"
                  value={newSaved}
                  onChange={(e) => setNewSaved(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Target Months</span>
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={newMonths}
                  onChange={(e) => setNewMonths(e.target.value)}
                  required
                />
              </label>
            </div>
            <div className="form-actions">
              <button type="submit" className="btn btn-primary">
                Create Savings Goal
              </button>
            </div>
          </form>
        )}

        <div className="goals-list">
          {goals.map((goal) => {
            const pct = Math.min(100, Math.round((goal.savedAmount / goal.targetAmount) * 100));
            const isSelected = activeGoal?.id === goal.id;
            return (
              <div
                key={goal.id}
                className={`goal-item ${isSelected ? 'goal-item--active' : ''}`}
                onClick={() => setSelectedGoalId(goal.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedGoalId(goal.id);
                }}
              >
                <div className="goal-item-top">
                  <div>
                    <div className="goal-name">{goal.name}</div>
                    <div className="goal-meta">
                      Target: <span className="mono">{formatMoney(goal.targetAmount, currency)}</span> in{' '}
                      {goal.targetMonths} mo
                    </div>
                  </div>
                  <div className="goal-pct mono">{pct}%</div>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
                <div className="goal-item-bottom">
                  <span className="muted">
                    Saved: <strong className="mono">{formatMoney(goal.savedAmount, currency)}</strong>
                  </span>
                  {goals.length > 1 && (
                    <button
                      type="button"
                      className="btn-link-danger"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteGoal(goal.id);
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {activeGoal && (
          <div className="allocate-bar">
            <span className="allocate-label">Log contribution to "{activeGoal.name}":</span>
            <div className="allocate-controls">
              <input
                type="number"
                min="1"
                value={allocateInput}
                onChange={(e) => setAllocateInput(e.target.value)}
                aria-label="Contribution amount"
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const amt = Number(allocateInput);
                  if (amt > 0) onAllocateToGoal(activeGoal.id, amt);
                }}
              >
                + Add Savings
              </button>
            </div>
          </div>
        )}
      </section>

      {activeGoal && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Actionable Plan Simulator</h2>
              <p className="card-subtitle">
                Auto-tuned from your {analytics.window === '1m' ? '30-day' : '60-day'} monthly averages. Drag sliders to customize.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setCustomCuts({})}
            >
              Auto-Suggest Cuts
            </button>
          </div>

          <div className="plan-summary-strip">
            <div className="plan-stat">
              <span className="plan-stat-label">Required / Month</span>
              <span className="plan-stat-val mono">{formatMoney(requiredMonthly, currency)}</span>
            </div>
            <div className="plan-stat">
              <span className="plan-stat-label">Current Surplus</span>
              <span className="plan-stat-val mono">{formatMoney(currentMonthlySurplus, currency)}</span>
            </div>
            <div className="plan-stat">
              <span className="plan-stat-label">Planned Trim Boost</span>
              <span className="plan-stat-val mono text-emerald">
                +{formatMoney(monthlySavedFromCuts, currency)}
              </span>
            </div>
            <div className="plan-stat">
              <span className="plan-stat-label">Projected Timeline</span>
              <span className="plan-stat-val mono">
                {plannedMonths !== null ? `${plannedMonths} mo` : 'N/A'}
                {monthsSaved > 0 && (
                  <span className="badge-positive"> ({monthsSaved} mo faster)</span>
                )}
              </span>
            </div>
          </div>

          <div className="sliders-list">
            {analytics.categoryBreakdown
              .filter((c) => c.category.id !== 'housing')
              .map((item) => {
                const pct = effectiveCuts[item.category.id as CategoryId] ?? 0;
                const monthlySave = (item.monthlyAverage * pct) / 100;
                return (
                  <div key={item.category.id} className="slider-row">
                    <div className="slider-head">
                      <div className="slider-cat">
                        <span
                          className="cat-dot"
                          style={{ backgroundColor: item.category.color }}
                        />
                        <span>{item.category.label}</span>
                        <span className="bucket-tag">{item.category.bucket}</span>
                      </div>
                      <div className="slider-numbers mono">
                        <span className="muted">
                          Avg {formatMoney(item.monthlyAverage, currency)}/mo
                        </span>
                        <span className={pct > 0 ? 'text-emerald' : 'muted'}>
                          {pct > 0 ? `-${pct}% (+${formatMoney(monthlySave, currency)})` : '0%'}
                        </span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="50"
                      step="5"
                      value={pct}
                      onChange={(e) =>
                        setCustomCuts((prev) => ({
                          ...prev,
                          [item.category.id]: Number(e.target.value),
                        }))
                      }
                      aria-label={`Trim ${item.category.label} percentage`}
                    />
                  </div>
                );
              })}
          </div>
        </section>
      )}
    </div>
  );
};
