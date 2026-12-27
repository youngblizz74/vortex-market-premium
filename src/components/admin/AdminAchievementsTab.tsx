import React, { useState } from 'react';
import { Award, Plus, Trash2, Edit3, CheckCircle2, AlertTriangle, Shield, Sparkles, X } from 'lucide-react';
import type { AchievementDefinition } from '../../types/marketplace';
import { getStoredAchievements, saveStoredAchievements } from '../../lib/rewards';

export function AdminAchievementsTab() {
  const [achievements, setAchievements] = useState<AchievementDefinition[]>(getStoredAchievements());
  const [activeTab, setActiveTab] = useState<'standard' | 'vip'>('standard');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  // Form state
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formReward, setFormReward] = useState('50');
  const [formTarget, setFormTarget] = useState('1');
  const [formMetric, setFormMetric] = useState<'signin' | 'downloads' | 'saved' | 'reviews' | 'referrals'>('downloads');
  const [formTier, setFormTier] = useState<'standard' | 'vip'>('standard');

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleStartAdd = (tier: 'standard' | 'vip') => {
    setIsAdding(true);
    setEditingId(null);
    setFormTitle('');
    setFormDesc('');
    setFormReward('50');
    setFormTarget('1');
    setFormMetric('downloads');
    setFormTier(tier);
    setError('');
  };

  const handleStartEdit = (item: AchievementDefinition) => {
    setEditingId(item.id);
    setIsAdding(false);
    setFormTitle(item.title);
    setFormDesc(item.description);
    setFormReward(String(item.rewardTokens));
    setFormTarget(String(item.target));
    setFormMetric(item.metric);
    setFormTier(item.tier || 'standard');
    setError('');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!formTitle.trim() || !formDesc.trim()) {
      setError('Title and description are required.');
      return;
    }

    const reward = Number(formReward);
    const target = Number(formTarget);
    if (!Number.isInteger(reward) || reward <= 0 || !Number.isInteger(target) || target <= 0) {
      setError('Reward tokens and target count must be positive numbers.');
      return;
    }

    let updated: AchievementDefinition[];
    if (isAdding) {
      const newDef: AchievementDefinition = {
        id: `ach-${Date.now()}`,
        title: formTitle.trim(),
        description: formDesc.trim(),
        rewardTokens: reward,
        target,
        metric: formMetric,
        tier: formTier,
      };
      updated = [...achievements, newDef];
    } else if (editingId) {
      updated = achievements.map((a) =>
        a.id === editingId
          ? {
              ...a,
              title: formTitle.trim(),
              description: formDesc.trim(),
              rewardTokens: reward,
              target,
              metric: formMetric,
              tier: formTier,
            }
          : a
      );
    } else {
      return;
    }

    saveStoredAchievements(updated);
    setAchievements(updated);
    setIsAdding(false);
    setEditingId(null);
    setNotice('Achievements list updated successfully!');
    window.setTimeout(() => setNotice(''), 3000);
  };

  const handleDelete = (id: string, title: string) => {
    const updated = achievements.filter((a) => a.id !== id);
    saveStoredAchievements(updated);
    setAchievements(updated);
    setConfirmDeleteId(null);
    setNotice(`Achievement "${title}" removed.`);
    window.setTimeout(() => setNotice(''), 3000);
  };

  const filteredItems = achievements.filter((a) => (a.tier || 'standard') === activeTab);

  return (
    <div className="space-y-6">
      {/* Header card */}
      <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-white">Achievements &amp; Rewards Management</h2>
            <p className="text-xs text-[#9CA3AF]">
              Add, edit, or remove Standard and VIP user achievements and VTX token payouts.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleStartAdd(activeTab)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0D0F13] text-xs font-bold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Achievement</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-medium flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Tier Tabs: Standard vs VIP */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-3">
        <button
          type="button"
          onClick={() => {
            setActiveTab('standard');
            setIsAdding(false);
            setEditingId(null);
          }}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
            activeTab === 'standard'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-[#13161D] text-[#9CA3AF] border border-white/10 hover:text-white'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Standard User Achievements ({achievements.filter((a) => (a.tier || 'standard') === 'standard').length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('vip');
            setIsAdding(false);
            setEditingId(null);
          }}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
            activeTab === 'vip'
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : 'bg-[#13161D] text-[#9CA3AF] border border-white/10 hover:text-white'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>VIP User Achievements ({achievements.filter((a) => a.tier === 'vip').length})</span>
        </button>
      </div>

      {/* Add / Edit Form Modal */}
      {(isAdding || editingId) && (
        <div className="p-6 rounded-2xl bg-[#13161D] border border-amber-500/35 shadow-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h3 className="font-display text-sm font-semibold text-white">
              {isAdding ? `Add New ${activeTab.toUpperCase()} Achievement` : 'Edit Achievement'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setEditingId(null);
              }}
              className="text-[#9CA3AF] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs text-[#9CA3AF]">Achievement Title</span>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Master Reviewer"
                className="w-full mt-1 px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-amber-400 rounded-xl text-sm text-white outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs text-[#9CA3AF]">Reward VTX Tokens</span>
              <input
                type="number"
                required
                min={1}
                value={formReward}
                onChange={(e) => setFormReward(e.target.value)}
                className="w-full mt-1 px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-amber-400 rounded-xl text-sm text-white outline-none"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="text-xs text-[#9CA3AF]">Description</span>
              <input
                type="text"
                required
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                placeholder="e.g. Write 5 detailed reviews on marketplace apps."
                className="w-full mt-1 px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-amber-400 rounded-xl text-sm text-white outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs text-[#9CA3AF]">Target Metric Count</span>
              <input
                type="number"
                required
                min={1}
                value={formTarget}
                onChange={(e) => setFormTarget(e.target.value)}
                className="w-full mt-1 px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-amber-400 rounded-xl text-sm text-white outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs text-[#9CA3AF]">Tracking Metric Type</span>
              <select
                value={formMetric}
                onChange={(e: any) => setFormMetric(e.target.value)}
                className="w-full mt-1 px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-amber-400 rounded-xl text-sm text-white outline-none"
              >
                <option value="downloads">Downloads Count</option>
                <option value="saved">Saved Favorites Count</option>
                <option value="reviews">Reviews Written Count</option>
                <option value="referrals">Referrals Count</option>
                <option value="signin">Account Sign-in</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs text-[#9CA3AF]">User Tier</span>
              <select
                value={formTier}
                onChange={(e: any) => setFormTier(e.target.value)}
                className="w-full mt-1 px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-amber-400 rounded-xl text-sm text-white outline-none"
              >
                <option value="standard">Standard User</option>
                <option value="vip">VIP User Only</option>
              </select>
            </label>

            {error && (
              <div className="sm:col-span-2 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300">
                {error}
              </div>
            )}

            <div className="sm:col-span-2 flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsAdding(false);
                  setEditingId(null);
                }}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0D0F13] text-xs font-bold"
              >
                {isAdding ? 'Create Achievement' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Achievements List Table */}
      <div className="bg-[#13161D] border border-white/10 rounded-2xl overflow-hidden shadow-xl">
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-white">
            {activeTab === 'standard' ? 'Standard User Achievements' : 'VIP Member Achievements'} ({filteredItems.length})
          </h3>
          <span className="text-[11px] text-[#9CA3AF]">VTX token rewards system</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-mono text-[#9CA3AF] bg-white/[0.02]">
                <th className="py-3 px-4">Title &amp; Description</th>
                <th className="py-3 px-4">Metric</th>
                <th className="py-3 px-4">Target</th>
                <th className="py-3 px-4">Reward</th>
                <th className="py-3 px-4">Tier</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {filteredItems.map((item) => (
                <tr key={item.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-white">{item.title}</p>
                    <p className="text-[11px] text-[#9CA3AF]">{item.description}</p>
                  </td>
                  <td className="py-3 px-4 font-mono text-emerald-400 uppercase text-[11px]">{item.metric}</td>
                  <td className="py-3 px-4 font-mono text-white">{item.target}</td>
                  <td className="py-3 px-4 font-mono text-amber-300 font-bold">+{item.rewardTokens} VTX</td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                        item.tier === 'vip'
                          ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                          : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      }`}
                    >
                      {item.tier || 'standard'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id, item.title)}
                          className="px-2.5 py-1 rounded-lg bg-red-500 text-white text-[11px] font-bold hover:bg-red-400"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-lg bg-white/10 text-white text-[11px] hover:bg-white/15"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          title="Edit Achievement"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-400 transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          title="Delete Achievement"
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
