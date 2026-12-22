import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entry } from "@/domain/ledger";
import type { Member } from "@/domain/members";
import type { Unsent, UnsentAnswer } from "@/domain/unsent";
import type { AccountOption } from "../libro/account-picker";
import { OfflineModeProvider } from "./offline-mode";
import { UnsentProvider } from "./unsent";
import { UnsentList } from "./unsent-list";
import type { StoredUnsent } from "./unsent-store";

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>() }));

vi.mock("./unsent-store", () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
  changeUnsent: async (
    owner: string,
    change: (items: StoredUnsent[]) => StoredUnsent[],
  ) => {
    const next = change(saved.lists.get(owner) ?? []);
    saved.lists.set(owner, next);
    return next;
  },
  anyUnsent: async () => false,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/sin-enviar",
}));

const OWNER = "iglesia-1:persona-1";
const REASON =
  "La cuenta «Nequi del pastor» está desactivada: reactívela o elija otra.";

const funds = [{ id: "f-gn", name: "General", kind: "GENERAL" as const }];
const accounts: AccountOption[] = [
  { id: "a-ef", name: "Efectivo", kind: "CASH", active: true, balance: null },
  {
    id: "a-ne",
    name: "Nequi del pastor",
    kind: "REGULAR",
    active: false,
    balance: null,
  },
];
const members: Member[] = [
  { id: "m-1", name: "Familia Cano Parra", type: "FAMILY", active: true },
];

const item = (
  index: number,
  extra: Partial<StoredUnsent> = {},
): StoredUnsent => ({
  kind: "INCOME",
  submissionId: `00000000-0000-4000-8000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T15:0${index}:00Z`),
  appVersion: "build-1",
  input: {
    date: "2026-12-20",
    concept: "",
    amount: "46.000",
    fundId: "f-gn",
    incomeClass: "TITHE",
    accountId: "a-ne",
    memberId: "m-1",
  },
  entry: { id: `00000000-0000-4000-8000-00000000000${index}` } as Entry,
  ...extra,
});

function show(send: (item: Unsent) => Promise<UnsentAnswer> = vi.fn()) {
  render(
    <OfflineModeProvider enabled owner={OWNER}>
      <UnsentProvider send={send}>
        <UnsentList funds={funds} accounts={accounts} members={members} />
      </UnsentProvider>
    </OfflineModeProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  saved.lists = new Map([[OWNER, [item(1, { errors: [REASON] })]]]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the Sin enviar screen with what the server refused (issue 442)", () => {
  it("shows the refused one with who, how much, where, and the reason in Spanish", async () => {
    show();

    expect(await screen.findByText("No se pudo enviar (1)")).toBeTruthy();
    expect(screen.getByText("Familia Cano Parra")).toBeTruthy();
    expect(screen.getByText("+$46.000")).toBeTruthy();
    expect(
      screen.getByText(
        /Diezmo · Nequi del pastor · registrado a las 10:01 a. m\./,
      ),
    ).toBeTruthy();
    expect(screen.getByText(REASON)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Corregir y reenviar" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Descartar" })).toBeTruthy();
  });

  it("says there is nothing unsent when the list is empty", async () => {
    saved.lists = new Map();
    show();

    expect(await screen.findByText("Nada sin enviar.")).toBeTruthy();
    expect(screen.queryByText(/No se pudo enviar/)).toBeNull();
  });

  it("shows what still waits apart, without refusing it", async () => {
    saved.lists = new Map([
      [
        OWNER,
        [
          item(1, { errors: [REASON] }),
          item(2, { input: { ...item(2).input, accountId: "a-ef" } }),
        ],
      ],
    ]);
    show(vi.fn(() => new Promise<UnsentAnswer>(() => undefined)));

    expect(await screen.findByText("No se pudo enviar (1)")).toBeTruthy();
    expect(screen.getByText("Esperando envío (1)")).toBeTruthy();
  });

  it("discarding asks first, keeps it if you cancel and removes it from the device if you confirm", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));

    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("¿Descartar el registro?")).toBeTruthy();
    expect(
      within(sheet).getByText(
        "No llegó al libro. Si lo descarta, no se podrá recuperar.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "Cancelar" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(saved.lists.get(OWNER)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Descartar",
      }),
    );

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toEqual([]));
    expect(await screen.findByText("Nada sin enviar.")).toBeTruthy();
  });

  it("correcting opens the form with what was typed, and sending it again is sent once with the same submission id", async () => {
    const send = vi.fn(async (): Promise<UnsentAnswer> => ({
      sent: true,
      entryId: "e",
    }));
    show(send);
    fireEvent.click(
      await screen.findByRole("button", { name: "Corregir y reenviar" }),
    );

    const sheet = await screen.findByRole("dialog");
    expect(
      (
        within(sheet).getByRole("textbox", {
          name: "Monto",
        }) as HTMLInputElement
      ).value,
    ).toBe("46.000");
    fireEvent.click(within(sheet).getByRole("radio", { name: "Efectivo" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Reenviar" }));

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        submissionId: item(1).submissionId,
        input: expect.objectContaining({ accountId: "a-ef" }),
      }),
    );
    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toEqual([]));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("a correction that still breaks a rule shows the reason in the form and keeps the item", async () => {
    const send = vi.fn();
    show(send);
    fireEvent.click(
      await screen.findByRole("button", { name: "Corregir y reenviar" }),
    );

    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Reenviar" }));

    expect((await within(sheet).findByRole("alert")).textContent).toContain(
      REASON,
    );
    expect(send).not.toHaveBeenCalled();
    expect(saved.lists.get(OWNER)).toHaveLength(1);
  });
});
