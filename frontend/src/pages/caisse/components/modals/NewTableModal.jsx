import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Plus, Truck } from "lucide-react";
import { PARTNER_TABLE_NUMBER } from "../../constants";

const NewTableModal = ({ open, onOpenChange, availableTableNumbers, onCreate, partnerTableUsed = false }) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-slate-800 border-slate-700 text-white max-w-md" data-testid="new-table-modal">
        <DialogHeader>
          <DialogTitle className="text-amber-500 flex items-center gap-2">
            <Plus className="w-5 h-5" />
            Ouvrir une Nouvelle Table
          </DialogTitle>
        </DialogHeader>
        <div className="py-4">
          {/* 🆕 Table partenaire BENIN RESTOO — paiement différé */}
          <button
            type="button"
            onClick={() => !partnerTableUsed && onCreate(PARTNER_TABLE_NUMBER)}
            disabled={partnerTableUsed}
            className={`w-full mb-4 rounded-xl border-2 px-4 py-3 flex items-center gap-3 text-left transition-all ${
              partnerTableUsed
                ? "bg-slate-700/40 border-slate-600 text-slate-500 cursor-not-allowed"
                : "bg-teal-500/10 border-teal-500/50 text-teal-100 hover:bg-teal-500/20"
            }`}
            data-testid="new-table-btn-benin-restoo"
          >
            <Truck className="w-6 h-6 shrink-0" />
            <span className="flex-1">
              <span className="block font-black text-base tracking-wide">BENIN RESTOO</span>
              <span className="block text-xs opacity-80">{partnerTableUsed ? "Déjà ouverte — sélectionnez-la dans la liste" : "Partenaire · paiement différé (non encaissé)"}</span>
            </span>
          </button>
          <p className="text-slate-400 text-sm mb-4">
            Ou sélectionnez un numéro de table (1-20) :
          </p>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 20 }, (_, i) => i + 1).map((num) => {
              const isAvailable = availableTableNumbers.includes(num);
              const isUsed = !isAvailable;
              return (
                <Button
                  key={num}
                  variant={isUsed ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => isAvailable && onCreate(num)}
                  disabled={isUsed}
                  data-testid={`new-table-btn-${num}`}
                  className={
                    isUsed
                      ? "bg-slate-700/50 text-slate-500 cursor-not-allowed"
                      : "border-amber-500/50 text-amber-400 hover:bg-amber-500 hover:text-white"
                  }
                >
                  T{num}
                </Button>
              );
            })}
          </div>
          <div className="flex items-center gap-4 mt-4 pt-4 border-t border-slate-700">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded bg-amber-500/30 border border-amber-500/50" />
              <span className="text-slate-400 text-xs">Disponible</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded bg-slate-700/50" />
              <span className="text-slate-400 text-xs">Occupée</span>
            </div>
          </div>
        </div>
        <Button
          variant="outline"
          onClick={() => onOpenChange(false)}
          className="w-full border-slate-600 text-slate-400"
          data-testid="new-table-cancel-btn"
        >
          Annuler
        </Button>
      </DialogContent>
    </Dialog>
  );
};

export default NewTableModal;
