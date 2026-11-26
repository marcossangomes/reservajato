"use client";

import { useState } from "react";
import {
  OwnerApiError,
  createBay,
  listBays,
  updateBay,
  type AffectedBooking,
  type OwnerBay,
} from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";
import { AffectedBookingsList } from "./AffectedBookingsList";
import { FormField, PrimaryButton, SecondaryButton, inputClass } from "./FormField";
import { PanelState } from "./PanelState";
import { errorMessage } from "./messages";
import { useLoader } from "./useLoader";

export function BaysPanel() {
  const { data, setData, status, reload } = useLoader(listBays);
  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<AffectedBooking[]>([]);

  function upsert(bay: OwnerBay) {
    setData((current) => {
      const list = current ?? [];
      return list.some((b) => b.id === bay.id)
        ? list.map((b) => (b.id === bay.id ? bay : b))
        : [...list, bay];
    });
  }

  async function run(id: string, action: () => Promise<OwnerBay>) {
    setBusyId(id);
    setError(null);
    setBlocking([]);
    try {
      upsert(await action());
      return true;
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof OwnerApiError && err.status === 409) setBlocking(err.bookings);
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function handleAdd(event: React.FormEvent) {
    event.preventDefault();
    if (!newName.trim()) return setError(ownerCopy.bays.nameRequired);
    if (await run("new", () => createBay(newName.trim()))) setNewName("");
  }

  async function handleRename(bay: OwnerBay) {
    if (!renameValue.trim()) return setError(ownerCopy.bays.nameRequired);
    if (await run(bay.id, () => updateBay(bay.id, { name: renameValue.trim() }))) setRenamingId(null);
  }

  return (
    <PanelState status={status} onRetry={reload}>
      {error && (
        <div role="alert" className="mb-3 rounded-lg bg-red-100 px-3 py-2 text-red-900">
          <p>{error}</p>
          {blocking.length > 0 && (
            <>
              <p className="mt-2 font-semibold">{ownerCopy.bays.blockedTitle}</p>
              <AffectedBookingsList bookings={blocking} />
            </>
          )}
        </div>
      )}

      <form onSubmit={handleAdd} className="flex flex-col gap-2" noValidate>
        <FormField id="bay-new" label={ownerCopy.bays.new}>
          <input id="bay-new" type="text" value={newName} placeholder={ownerCopy.bays.name}
            onChange={(e) => setNewName(e.target.value)} className={inputClass()} />
        </FormField>
        <PrimaryButton type="submit" disabled={busyId === "new"}>
          {ownerCopy.settings.add}
        </PrimaryButton>
      </form>

      {data && data.length === 0 && <p className="py-6 text-center">{ownerCopy.bays.empty}</p>}
      <ul className="mt-4 flex flex-col gap-3">
        {data?.map((bay) => (
          <li key={bay.id}
            className={`rounded-xl border-2 p-4 ${bay.active ? "border-slate-300" : "border-slate-200 bg-slate-100 text-slate-700"}`}>
            {renamingId === bay.id ? (
              <div className="flex flex-col gap-2">
                <FormField id={`bay-rename-${bay.id}`} label={ownerCopy.bays.name}>
                  <input id={`bay-rename-${bay.id}`} type="text" value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)} className={inputClass()} />
                </FormField>
                <div className="flex gap-2">
                  <SecondaryButton type="button" onClick={() => setRenamingId(null)} className="flex-1">
                    {ownerCopy.cancel}
                  </SecondaryButton>
                  <PrimaryButton type="button" disabled={busyId === bay.id}
                    onClick={() => void handleRename(bay)} className="flex-1">
                    {ownerCopy.save}
                  </PrimaryButton>
                </div>
              </div>
            ) : (
              <>
                <p className="font-bold">
                  {bay.name}
                  {!bay.active && <span className="font-normal"> · {ownerCopy.settings.inactive}</span>}
                </p>
                <div className="mt-3 flex gap-2">
                  <SecondaryButton type="button" className="flex-1"
                    onClick={() => { setRenamingId(bay.id); setRenameValue(bay.name); }}>
                    {ownerCopy.edit}
                  </SecondaryButton>
                  <SecondaryButton type="button" className="flex-1" disabled={busyId === bay.id}
                    onClick={() => void run(bay.id, () => updateBay(bay.id, { active: !bay.active }))}>
                    {bay.active ? ownerCopy.settings.deactivate : ownerCopy.settings.activate}
                  </SecondaryButton>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </PanelState>
  );
}
