/**
 * CoachDayClosuresList — Liste & détail des clôtures de journée du Coach Jeux.
 *
 * Profil ADMIN uniquement. Affiché dans l'onglet "Rapports Cuisine & Jeux"
 * du RecoupementPanel.
 *
 * Mêmes mécanismes que CuisineDayClosuresList :
 *   - vue résumé agrégée
 *   - liste avec top jeux
 *   - modal détail (KPIs + top + détail bon par bon)
 *   - suppression auditée
 */
import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { toast } from "sonner";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Gamepad2, RefreshCw, Loader2, Lock, Eye, Hash, CheckCircle2, Clock,
  Trash2, Trophy, FileText, Calendar, Users, Receipt, XCircle,
} from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const fmt = (n) => Math.round(Number(n || 0)).toLocaleString("fr-FR");

const STATUS_COLORS = {
  pending: "bg-amber-500/20 text-amber-200",
  attached: "bg-blue-500/20 text-blue-200",
  invoiced: "bg-emerald-500/20 text-emerald-100",
  rejected: "bg-rose-500/20 text-rose-200",
};
const STATUS_LABEL = {
  pending: "En attente",
  attached: "Rattaché",
  invoiced: "Facturé",
  rejected: "Refusé",
};

const CoachDayClosuresList = ({ currentUser }) => {
  const [closures, setClosures] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const actorRole = currentUser?.role || "admin";

  const fetchClosures = useCallback(async () => {
    setLoading(true);
    try {
      const r = await axios.get(`${API}/jeux/day-closures`, {
        params: {
          actor_role: actorRole,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
        },
      });
      setClosures(r.data.closures || []);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Erreur chargement clôtures Coach");
    } finally {
      setLoading(false);
    }
  }, [actorRole, dateFrom, dateTo]);

  useEffect(() => { fetchClosures(); }, [fetchClosures]);

  const openDetail = async (c) => {
    setDetail({ ...c, bons: null });
    setDetailLoading(true);
    try {
      const r = await axios.get(`${API}/jeux/day-closures/${c.id}`, {
        params: { actor_role: actorRole },
      });
      setDetail(r.data);
    } catch (e) {
      toast.error("Erreur chargement détail");
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const deleteClosure = async (e, c) => {
    e.stopPropagation();
    if (!window.confirm(`Supprimer la clôture du ${c.date} (${c.total_bons} bon(s)) ?`)) return;
    try {
      await axios.delete(`${API}/jeux/day-closures/${c.id}`, {
        params: { actor_role: actorRole, actor_name: currentUser?.full_name || currentUser?.username || "Admin" },
      });
      toast.success("Clôture supprimée");
      fetchClosures();
    } catch (e) {
      toast.error(e.response?.data?.detail || "Erreur");
    }
  };

  const totals = closures.reduce((acc, c) => ({
    bons: acc.bons + (c.total_bons || 0),
    parties: acc.parties + (c.total_parties || 0),
    revenue: acc.revenue + (c.total_revenue || 0),
  }), { bons: 0, parties: 0, revenue: 0 });

  return (
    <Card className="bg-slate-800/50 border-purple-500/30" data-testid="coach-day-closures-list">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center justify-between flex-wrap gap-2">
          <span className="flex items-center gap-2">
            <Gamepad2 className="w-5 h-5 text-purple-400" />
            Clôtures de journée — Coach Jeux
            <Badge className="bg-purple-500/20 text-purple-200">{closures.length}</Badge>
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <Calendar className="w-3.5 h-3.5" /> du
            </div>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
                   className="bg-slate-900 border-slate-700 h-8 text-xs w-[140px]" data-testid="coach-closures-date-from" />
            <span className="text-[10px] text-slate-400">au</span>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
                   className="bg-slate-900 border-slate-700 h-8 text-xs w-[140px]" data-testid="coach-closures-date-to" />
            <Button variant="ghost" size="sm" onClick={fetchClosures} disabled={loading}
                    className="text-slate-300 h-8 text-[11px]" data-testid="coach-closures-refresh">
              {loading ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <RefreshCw className="w-3 h-3 mr-1" />}
              Actualiser
            </Button>
          </div>
        </CardTitle>
      </CardHeader>

      {closures.length > 0 && (
        <CardContent className="pt-0 pb-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" data-testid="coach-closures-aggregate">
            <div className="bg-slate-900/60 rounded p-2 text-center border border-slate-700">
              <p className="text-[9px] text-slate-400 uppercase tracking-wider">Bons</p>
              <p className="text-xl font-black text-blue-300">{totals.bons}</p>
            </div>
            <div className="bg-slate-900/60 rounded p-2 text-center border border-slate-700">
              <p className="text-[9px] text-slate-400 uppercase tracking-wider">Parties</p>
              <p className="text-xl font-black text-purple-300">{totals.parties}</p>
            </div>
            <div className="bg-slate-900/60 rounded p-2 text-center border border-slate-700">
              <p className="text-[9px] text-slate-400 uppercase tracking-wider">CA Jeux</p>
              <p className="text-xl font-black text-emerald-300">{fmt(totals.revenue)} F</p>
            </div>
          </div>
        </CardContent>
      )}

      <CardContent className="space-y-2">
        {closures.length === 0 && !loading && (
          <p className="text-slate-500 italic text-center py-6 text-sm" data-testid="coach-closures-empty">
            Aucune clôture de journée transmise par le Coach Jeux pour la période sélectionnée.
          </p>
        )}
        {closures.map((c) => (
          <div key={c.id}
               className="bg-slate-900/60 border border-slate-700 rounded-lg p-3 text-xs hover:border-purple-500/40 transition cursor-pointer"
               onClick={() => openDetail(c)}
               data-testid={`coach-closure-row-${c.id}`}>
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Gamepad2 className="w-4 h-4 text-purple-400" />
                  <span className="font-bold text-slate-100">{c.closed_by}</span>
                  <Badge className="bg-slate-700 text-slate-200 text-[10px]">
                    {(() => {
                      try { return format(new Date(c.date + "T00:00:00"), "EEE d MMM yyyy", { locale: fr }); }
                      catch { return c.date; }
                    })()}
                  </Badge>
                  <Badge className="bg-emerald-500/30 text-emerald-200 text-[10px]">
                    <Lock className="w-2.5 h-2.5 mr-0.5" />
                    Clôturé {c.closed_at ? format(new Date(c.closed_at), "HH:mm") : ""}
                  </Badge>
                </div>
                <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-x-3">
                  <span><strong className="text-blue-300">{c.total_bons}</strong> bon{c.total_bons > 1 ? "s" : ""}</span>
                  <span>· <strong className="text-purple-300">{c.total_parties}</strong> partie{c.total_parties > 1 ? "s" : ""}</span>
                  <span>· <strong className="text-emerald-300">{fmt(c.total_revenue)}</strong> F</span>
                  {c.status_breakdown?.rejected > 0 && (
                    <span>· <strong className="text-rose-300">{c.status_breakdown.rejected}</strong> refusé{c.status_breakdown.rejected > 1 ? "s" : ""}</span>
                  )}
                </div>
                {c.top_jeux && c.top_jeux.length > 0 && (
                  <p className="text-[10px] text-slate-500 mt-1 truncate">
                    <Trophy className="w-3 h-3 inline mr-0.5 text-amber-500" />
                    Top : {c.top_jeux.slice(0, 3).map(t => `${t.name} (×${t.parties})`).join(", ")}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button size="sm" variant="ghost" className="text-cyan-300 h-7 text-[10px]">
                  <Eye className="w-3 h-3 mr-1" /> Voir détail
                </Button>
                <Button size="sm" variant="ghost"
                        onClick={(e) => deleteClosure(e, c)}
                        className="text-rose-400 hover:text-rose-300 h-7 w-7 p-0"
                        data-testid={`coach-closure-delete-${c.id}`}
                        title="Supprimer (admin)">
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </CardContent>

      {/* MODAL — Détail */}
      <Dialog open={!!detail} onOpenChange={(o) => { if (!o) setDetail(null); }}>
        <DialogContent className="max-w-4xl w-[98vw] max-h-[92vh] bg-slate-900 border-purple-500/40 text-white p-0 overflow-hidden">
          <DialogHeader className="p-3 border-b border-slate-700">
            <DialogTitle className="text-sm flex items-center gap-2">
              <Gamepad2 className="w-4 h-4 text-purple-400" />
              Clôture Coach Jeux — {detail?.date} — {detail?.closed_by}
            </DialogTitle>
          </DialogHeader>
          <div className="p-3 overflow-y-auto max-h-[calc(92vh-60px)] space-y-3">
            {detailLoading && (
              <div className="text-center py-6">
                <Loader2 className="w-5 h-5 mx-auto animate-spin text-slate-400" />
              </div>
            )}
            {detail && !detailLoading && (
              <>
                {/* Totaux */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="bg-slate-800/60 rounded p-2 text-center border border-slate-700">
                    <p className="text-[9px] text-slate-400 uppercase tracking-wider">Bons</p>
                    <p className="text-2xl font-black text-blue-300">{detail.total_bons || 0}</p>
                  </div>
                  <div className="bg-slate-800/60 rounded p-2 text-center border border-slate-700">
                    <p className="text-[9px] text-slate-400 uppercase tracking-wider">Parties</p>
                    <p className="text-2xl font-black text-purple-300">{detail.total_parties || 0}</p>
                  </div>
                  <div className="bg-slate-800/60 rounded p-2 text-center border border-slate-700">
                    <p className="text-[9px] text-slate-400 uppercase tracking-wider">CA Jeux</p>
                    <p className="text-xl font-black text-emerald-300">{fmt(detail.total_revenue)} F</p>
                  </div>
                  <div className="bg-slate-800/60 rounded p-2 text-center border border-slate-700">
                    <p className="text-[9px] text-slate-400 uppercase tracking-wider">Refusés</p>
                    <p className="text-2xl font-black text-rose-300">{detail.status_breakdown?.rejected || 0}</p>
                  </div>
                </div>

                {/* Top jeux */}
                {detail.top_jeux && detail.top_jeux.length > 0 && (
                  <Card className="bg-slate-800/40 border-purple-500/30">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Trophy className="w-4 h-4 text-amber-400" />
                        Top jeux joués
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {detail.top_jeux.map((it, i) => (
                          <div key={i} className="flex items-center justify-between bg-slate-900/50 rounded px-2.5 py-1.5 text-xs border border-slate-700">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span className="text-purple-400 font-bold w-5">{i + 1}.</span>
                              <span className="truncate text-slate-100">{it.name}</span>
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <Badge className="bg-purple-500/30 text-purple-200 text-[10px]">×{it.parties}</Badge>
                              <Badge className="bg-emerald-500/20 text-emerald-200 text-[10px]">{fmt(it.revenue)} F</Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Détail bons */}
                <Card className="bg-slate-800/40 border-slate-700">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <FileText className="w-4 h-4 text-cyan-400" />
                      Détail des {detail.bons?.length || 0} bon{(detail.bons?.length || 0) > 1 ? "s" : ""}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {(detail.bons || []).map((b, idx) => (
                      <div key={b.id || idx} className="border border-slate-700 bg-slate-900/40 rounded p-2 text-xs" data-testid={`coach-closure-detail-bon-${idx}`}>
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <Badge className={`${STATUS_COLORS[b.status] || "bg-slate-700"} text-[10px]`}>
                            {STATUS_LABEL[b.status] || b.status}
                          </Badge>
                          {b.players && (
                            <span className="text-[10px] text-slate-400 flex items-center gap-1">
                              <Users className="w-2.5 h-2.5" /> {b.players}
                            </span>
                          )}
                          {b.table_number != null && (
                            <Badge className="bg-blue-500/20 text-blue-200 text-[10px]">
                              <Hash className="w-2.5 h-2.5 inline mr-0.5" /> T{b.table_number}
                            </Badge>
                          )}
                          {b.invoice_number && (
                            <Badge className="bg-emerald-500/20 text-emerald-200 text-[10px]">
                              <Receipt className="w-2.5 h-2.5 inline mr-0.5" /> {b.invoice_number}
                            </Badge>
                          )}
                          {b.rejection_reason && (
                            <span className="text-[10px] text-rose-300 flex items-center gap-1">
                              <XCircle className="w-2.5 h-2.5" /> {b.rejection_reason}
                            </span>
                          )}
                          <Badge className="bg-emerald-700/40 text-emerald-100 text-[10px] ml-auto">
                            {fmt(b.total)} F
                          </Badge>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5">
                          {(b.items || []).map((it, j) => (
                            <div key={j} className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-200 truncate flex items-center gap-1">
                                <Gamepad2 className="w-3 h-3 text-purple-400 shrink-0" />
                                {it.jeu_name}
                              </span>
                              <span className="text-slate-400 font-mono shrink-0 ml-2">
                                {it.billing_mode === "hourly" ? `${it.hours}h` : `×${it.parties}`}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default CoachDayClosuresList;
