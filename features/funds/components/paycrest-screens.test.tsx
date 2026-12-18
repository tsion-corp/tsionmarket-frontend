import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "@/messages/en.json";
import { SETTLE_CHAINS } from "@/lib/deposit";

// Wiring tests for both Paycrest screens through the real hooks and a real
// query client. Only the HTTP layer (apiFetch), the wallet send and the
// session are faked, so these cover what the screens send to /api/paycrest
// and what they do with each answer.

const WALLET = "0x1111111111111111111111111111111111111111";
const RECEIVE = "0x2222222222222222222222222222222222222222";

const apiFetch = vi.hoisted(() => vi.fn());
const sendToken = vi.hoisted(() => vi.fn());
const portfolio = vi.hoisted(() => ({ rawBalance: "100000000" }));
const auth = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("@/lib/api", () => ({ apiFetch }));
vi.mock("@/hooks/use-auth-session", () => ({
  useAuthSession: () => ({
    authenticated: true,
    evmAddress: WALLET,
    solanaAddress: null,
    userId: auth.userId,
  }),
}));
vi.mock("@/hooks/use-portfolio", () => ({
  usePortfolio: () => ({
    tokens: [
      {
        network: SETTLE_CHAINS.base.alchemyNetwork,
        symbol: "USDC",
        rawBalance: portfolio.rawBalance,
        decimals: 6,
        balance: Number(portfolio.rawBalance) / 1e6,
      },
    ],
    refetch: vi.fn(),
  }),
}));
vi.mock("@/hooks/use-withdraw", () => ({ useSendToken: () => ({ sendToken }) }));
vi.mock("@/components/ui/modal-shell", () => ({ useModalScreen: () => undefined }));
// The calendar popover is exercised in its own tests; here it is just a value.
vi.mock("@/features/funds/components/kyc/date-field", () => ({
  DateField: ({
    label,
    value,
    onChange,
    error,
  }: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    error: string | null;
  }) => (
    <label>
      {label}
      <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
      {error ? <span>{error}</span> : null}
    </label>
  ),
}));

import { PaycrestWithdrawScreen } from "./paycrest-withdraw-screen";
import { PaycrestDepositScreen } from "./paycrest-deposit-screen";

function ok(data: unknown) {
  return new Response(JSON.stringify({ success: true, data }), { status: 200 });
}

const offrampOrder = {
  id: "off-1",
  status: "initiated",
  direction: "offramp",
  amount: "25",
  rate: "1441.2",
  txHash: null,
  paymentReference: null,
  deposit: {
    kind: "crypto",
    network: "base",
    receiveAddress: RECEIVE,
    amountToTransfer: "25.62",
    currency: "USDC",
    validUntil: "2026-11-24T10:05:00Z",
    memo: null,
  },
};

const USER_ID = "user-1";
const PROFILE_PATH = `/api/user-management/users/${USER_ID}/paycrest/profile`;
const savedProfile = {
  currency: "NGN",
  institution: "GTBINGLA",
  accountIdentifierMasked: "••••••6789",
  accountName: "ADA OBI",
  idType: "BVN",
  idNumberMasked: "•••••••5678",
  updatedAt: "2026-12-18T12:00:00.000Z",
};

const onrampOrder = {
  id: "on-1",
  status: "initiated",
  direction: "onramp",
  amount: "34.2",
  rate: "1459.71",
  txHash: null,
  paymentReference: null,
  deposit: {
    kind: "fiat",
    institution: "Guaranty Trust Bank",
    accountIdentifier: "9988776655",
    accountName: "Provider / Ada Obi",
    amountToTransfer: "50000",
    currency: "NGN",
    validUntil: "2026-11-24T10:05:00Z",
  },
};

let orderStatus = "validated";
let savedProfileFixture: typeof savedProfile | null = null;
let savedProfileErrorStatus: number | null = null;

function routes(path: string, init?: RequestInit) {
  if (path === PROFILE_PATH) {
    if (init?.method === "DELETE") return ok({ deleted: true });
    if (savedProfileErrorStatus !== null) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: "NOT_CONFIGURED", message: "not configured" },
        }),
        { status: savedProfileErrorStatus }
      );
    }
    return ok(savedProfileFixture);
  }
  if (path === "/api/paycrest/institutions/NGN") {
    return ok([
      { code: "GTBINGLA", name: "Guaranty Trust Bank", type: "bank" },
      { code: "OPAYNGPC", name: "OPay", type: "mobile_money" },
    ]);
  }
  if (path === "/api/paycrest/verify-account") return ok({ accountName: "ADA OBI" });
  if (path.startsWith("/api/paycrest/rates/USDC/")) {
    return ok({ buy: null, sell: { rate: "1441.2", providerIds: ["YyPrHKaI"] } });
  }
  if (path.startsWith("/api/paycrest/fees/USDC/")) {
    const amount = Number(path.split("/").at(-1));
    const total = Math.ceil(amount * 100) / 100 + Math.round(amount * 2) / 100 + 0.02;
    return ok({
      senderFeePercent: "2",
      senderFee: (Math.round(amount * 2) / 100).toFixed(2),
      transactionFee: "0.02",
      amountToTransfer: total.toFixed(2),
    });
  }
  if (path === "/api/paycrest/orders/offramp") return ok(offrampOrder);
  if (path === "/api/paycrest/orders/onramp") return ok(onrampOrder);
  if (path === "/api/paycrest/orders/off-1") return ok({ ...offrampOrder, status: orderStatus });
  if (path === "/api/paycrest/orders/on-1") return ok({ ...onrampOrder, status: orderStatus });
  throw new Error(`unexpected ${init?.method ?? "GET"} ${path}`);
}

function bodyOf(path: string) {
  const call = apiFetch.mock.calls.find(([p]) => p === path);
  return JSON.parse(String((call![1] as RequestInit).body));
}

function renderWith(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

async function pickVerifiedAccount() {
  fireEvent.click(screen.getByRole("button", { name: /Select bank/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Guaranty Trust Bank" }));
  // Mobile-money institutions are not offered as banks.
  expect(screen.queryByRole("button", { name: "OPay" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Account number"), { target: { value: "0123456789" } });
  await screen.findByText("ADA OBI");
}

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockImplementation(async (path: string, init?: RequestInit) => routes(path, init));
  window.sessionStorage.clear();
  sendToken.mockReset();
  sendToken.mockResolvedValue("0xhash");
  portfolio.rawBalance = "100000000";
  orderStatus = "validated";
  auth.userId = null;
  savedProfileFixture = null;
  savedProfileErrorStatus = null;
});

afterEach(cleanup);

describe("PaycrestWithdrawScreen", () => {
  it("opens an order and sends exactly amountToTransfer to the receive address", async () => {
    renderWith(<PaycrestWithdrawScreen onBack={vi.fn()} />);
    await pickVerifiedAccount();

    fireEvent.change(screen.getByLabelText("Amount (USDC)"), { target: { value: "25" } });
    // 25 USDC at 1441.2 = ₦36,030
    await screen.findByText("You receive about ₦36,030");

    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await screen.findByText("Paid to your bank");

    expect(bodyOf("/api/paycrest/orders/offramp")).toMatchObject({
      amount: "25",
      token: "USDC",
      currency: "NGN",
      rate: "1441.2",
      providerIds: ["YyPrHKaI"],
      recipient: {
        institution: "GTBINGLA",
        accountIdentifier: "0123456789",
        accountName: "ADA OBI",
      },
    });
    // The browser never names a wallet; the proxy does.
    expect(bodyOf("/api/paycrest/orders/offramp")).not.toHaveProperty("refundAddress");
    expect(sendToken).toHaveBeenCalledWith(
      expect.objectContaining({
        to: RECEIVE,
        amount: 25_620_000n,
        tokenAddress: SETTLE_CHAINS.base.usdc,
      })
    );
  });

  it("sends nothing when the fees take the transfer past the balance", async () => {
    portfolio.rawBalance = "25000000"; // exactly 25 USDC
    renderWith(<PaycrestWithdrawScreen onBack={vi.fn()} />);
    await pickVerifiedAccount();
    fireEvent.change(screen.getByLabelText("Amount (USDC)"), { target: { value: "25" } });

    await screen.findByText(/needs 25.52 USDC/);
    expect(screen.getByRole("button", { name: "Withdraw" })).toBeDisabled();
    expect(sendToken).not.toHaveBeenCalled();
    expect(apiFetch.mock.calls.some(([path]) => path === "/api/paycrest/orders/offramp")).toBe(
      false
    );
  });

  it("sets the balance shortcut to an amount that covers the fees", async () => {
    portfolio.rawBalance = "25000000"; // 25 USDC
    renderWith(<PaycrestWithdrawScreen onBack={vi.fn()} />);
    await pickVerifiedAccount();
    const balance = await screen.findByRole("button", { name: /Balance 25$/ });
    await waitFor(() => expect(balance).toBeEnabled());
    fireEvent.click(balance);
    const input = screen.getByLabelText("Amount (USDC)") as HTMLInputElement;
    expect(input.value).toBe("24.48");
    await screen.findByText("You receive about ₦35,280.57");
    expect(screen.getByRole("button", { name: "Withdraw" })).toBeEnabled();
  });

  it("reuses the open order when a failed send is retried", async () => {
    const openOrder = {
      ...offrampOrder,
      deposit: { ...offrampOrder.deposit, validUntil: "2099-01-01T00:00:00Z" },
    };
    apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/paycrest/orders/offramp") return ok(openOrder);
      if (path === "/api/paycrest/orders/off-1") return ok(openOrder);
      return routes(path, init);
    });
    sendToken
      .mockRejectedValueOnce(new Error("Your session expired. Sign in again."))
      .mockResolvedValueOnce("0xhash");

    renderWith(<PaycrestWithdrawScreen onBack={vi.fn()} />);
    await pickVerifiedAccount();
    fireEvent.change(screen.getByLabelText("Amount (USDC)"), { target: { value: "25" } });
    await screen.findByText("You receive about ₦36,030");
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(sendToken).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Withdraw" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(sendToken).toHaveBeenCalledTimes(2));

    expect(
      apiFetch.mock.calls.filter(([path]) => path === "/api/paycrest/orders/offramp")
    ).toHaveLength(1);
  });

  it("shows the rail's error and sends nothing when the order cannot be created", async () => {
    apiFetch.mockImplementation(async (path: string, init?: RequestInit) =>
      path === "/api/paycrest/orders/offramp"
        ? new Response(
            JSON.stringify({
              success: false,
              error: { code: "UPSTREAM", message: "Invalid account" },
            }),
            { status: 400 }
          )
        : routes(path, init)
    );
    renderWith(<PaycrestWithdrawScreen onBack={vi.fn()} />);
    await pickVerifiedAccount();
    fireEvent.change(screen.getByLabelText("Amount (USDC)"), { target: { value: "25" } });
    await screen.findByText("You receive about ₦36,030");
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Withdraw" })).toBeEnabled());
    expect(sendToken).not.toHaveBeenCalled();
    expect(screen.queryByText("Paid to your bank")).not.toBeInTheDocument();
  });

  it("explains a failed bank list and lets the user retry", async () => {
    apiFetch.mockImplementation(async (path: string, init?: RequestInit) =>
      path === "/api/paycrest/institutions/NGN"
        ? new Response(JSON.stringify({ success: false, error: { code: "X", message: "x" } }), {
            status: 502,
          })
        : routes(path, init)
    );
    renderWith(<PaycrestWithdrawScreen onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Select bank/ }));
    expect(await screen.findByText("Couldn't load the bank list.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("PaycrestDepositScreen", () => {
  it("lets the first step continue on an amount alone", () => {
    renderWith(<PaycrestDepositScreen onBack={vi.fn()} />);
    const next = screen.getByRole("button", { name: "Continue" });

    expect(next).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Amount (NGN)"), { target: { value: "50000" } });
    expect(next).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Amount (NGN)"), { target: { value: "0" } });
    expect(next).toBeDisabled();
  });

  async function fillForm() {
    renderWith(<PaycrestDepositScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Amount (NGN)"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await pickVerifiedAccount();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: "1990-04-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("11-digit BVN"), { target: { value: "22212345678" } });
  }

  it("sends the KYC with the verified account name and shows where to pay", async () => {
    orderStatus = "initiated";
    await fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Get payment details" }));

    expect(await screen.findByText("9988776655")).toBeInTheDocument();
    expect(screen.getByText("₦50,000")).toBeInTheDocument();
    expect(screen.getAllByText("Waiting for your transfer").length).toBeGreaterThan(0);

    expect(bodyOf("/api/paycrest/orders/onramp")).toMatchObject({
      amount: "50000",
      token: "USDC",
      currency: "NGN",
      refundAccount: {
        institution: "GTBINGLA",
        accountIdentifier: "0123456789",
        accountName: "ADA OBI",
      },
      kyc: { fullName: "ADA OBI", birthDate: "1990-04-12", idType: "BVN", idNumber: "22212345678" },
    });
  });

  it("reports the USDC once the order settles", async () => {
    orderStatus = "settled";
    await fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Get payment details" }));
    expect(await screen.findByText("USDC added")).toBeInTheDocument();
    expect(screen.getByText("34.2 USDC is now in your wallet.")).toBeInTheDocument();
  });

  it("keeps the active order when the instructions are dismissed", async () => {
    orderStatus = "pending";
    await fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Get payment details" }));
    expect(await screen.findByText("9988776655")).toBeInTheDocument();
    expect(screen.getByText("Waiting for your transfer")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    const draft = JSON.parse(window.sessionStorage.getItem("wsws.paycrest.deposit.v1") ?? "{}") as {
      order?: { id?: string };
    };
    expect(draft.order?.id).toBe("on-1");
  });

  it("replaces an expired order with fresh payment details in one tap", async () => {
    orderStatus = "expired";
    await fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Get payment details" }));
    expect(await screen.findByText("Payment expired")).toBeInTheDocument();

    const freshOrder = {
      ...onrampOrder,
      id: "on-2",
      status: "initiated",
      deposit: {
        ...onrampOrder.deposit,
        accountIdentifier: "1122334455",
        amountToTransfer: "50000",
      },
    };
    apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/paycrest/orders/onramp") return ok(freshOrder);
      if (path === "/api/paycrest/orders/on-2") return ok(freshOrder);
      return routes(path, init);
    });

    fireEvent.click(screen.getByRole("button", { name: "Get new payment details" }));
    expect(await screen.findByText("1122334455")).toBeInTheDocument();
    expect(
      apiFetch.mock.calls.filter(([path]) => path === "/api/paycrest/orders/onramp")
    ).toHaveLength(2);
  });

  it("keeps the button off for anyone under 18", async () => {
    renderWith(<PaycrestDepositScreen onBack={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Amount (NGN)"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await pickVerifiedAccount();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: "2015-01-01" } });
    expect(screen.getByText("You must be 18 or over.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("never writes raw bank, DOB or ID details to sessionStorage during the manual flow", async () => {
    await fillForm();
    const stored = window.sessionStorage.getItem("wsws.paycrest.deposit.v1") ?? "";
    const draft = JSON.parse(stored) as Record<string, unknown>;
    expect(draft).not.toHaveProperty("account");
    expect(draft).not.toHaveProperty("birthDate");
    expect(draft).not.toHaveProperty("idNumber");
    expect(stored).not.toContain("0123456789");
    expect(stored).not.toContain("1990-04-12");
    expect(stored).not.toContain("22212345678");
  });

  it("strips raw fields from a legacy sessionStorage draft and keeps the non-PII state", () => {
    window.sessionStorage.setItem(
      "wsws.paycrest.deposit.v1",
      JSON.stringify({
        step: 3,
        amountInput: "50000",
        account: {
          institution: "GTBINGLA",
          accountIdentifier: "0123456789",
          accountName: "ADA OBI",
        },
        birthDate: "1990-04-12",
        idType: "BVN",
        idNumber: "22212345678",
        order: null,
      })
    );
    renderWith(<PaycrestDepositScreen onBack={vi.fn()} />);
    const stored = window.sessionStorage.getItem("wsws.paycrest.deposit.v1") ?? "";
    expect(JSON.parse(stored)).toEqual({
      step: 3,
      amountInput: "50000",
      idType: "BVN",
      order: null,
    });
    expect(stored).not.toContain("0123456789");
    expect(stored).not.toContain("1990-04-12");
    expect(stored).not.toContain("22212345678");
  });

  it("shows the saved masked profile and asks the server to reuse it without raw KYC", async () => {
    auth.userId = USER_ID;
    savedProfileFixture = savedProfile;
    orderStatus = "initiated";
    renderWith(<PaycrestDepositScreen onBack={vi.fn()} />);
    await screen.findByLabelText("Step 1 of 2");

    fireEvent.change(screen.getByLabelText("Amount (NGN)"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Your saved details")).toBeInTheDocument();
    expect(await screen.findByText("Guaranty Trust Bank")).toBeInTheDocument();
    expect(screen.getByText("ADA OBI · ••••••6789")).toBeInTheDocument();
    expect(screen.getByText(/BVN •••••••5678/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Get payment details" }));
    expect(await screen.findByText("9988776655")).toBeInTheDocument();
    const body = bodyOf("/api/paycrest/orders/onramp");
    expect(body).toMatchObject({
      amount: "50000",
      token: "USDC",
      currency: "NGN",
      useSavedProfile: true,
    });
    expect(body).not.toHaveProperty("refundAccount");
    expect(body).not.toHaveProperty("kyc");
    const call = apiFetch.mock.calls.find(([path]) => path === PROFILE_PATH);
    expect(call?.[1]).toEqual({});
    const stored = window.sessionStorage.getItem("wsws.paycrest.deposit.v1") ?? "";
    expect(stored).not.toContain("22212345678");
    expect(stored).not.toContain("0123456789");
  });

  it("lets the user replace saved details with freshly entered ones", async () => {
    auth.userId = USER_ID;
    savedProfileFixture = savedProfile;
    orderStatus = "initiated";
    renderWith(<PaycrestDepositScreen onBack={vi.fn()} />);
    await screen.findByLabelText("Step 1 of 2");
    fireEvent.change(screen.getByLabelText("Amount (NGN)"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Your saved details");

    fireEvent.click(screen.getByRole("button", { name: "Change details" }));
    expect(await screen.findByLabelText("Step 2 of 4")).toBeInTheDocument();
    await pickVerifiedAccount();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: "1990-04-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("11-digit BVN"), { target: { value: "22212345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Get payment details" }));
    expect(await screen.findByText("9988776655")).toBeInTheDocument();

    const body = bodyOf("/api/paycrest/orders/onramp");
    expect(body).not.toHaveProperty("useSavedProfile");
    expect(body).toMatchObject({
      refundAccount: {
        institution: "GTBINGLA",
        accountIdentifier: "0123456789",
        accountName: "ADA OBI",
      },
      kyc: {
        fullName: "ADA OBI",
        birthDate: "1990-04-12",
        idType: "BVN",
        idNumber: "22212345678",
      },
    });
  });

  it("removes saved details on request and returns to the manual form", async () => {
    auth.userId = USER_ID;
    savedProfileFixture = savedProfile;
    renderWith(<PaycrestDepositScreen onBack={vi.fn()} />);
    await screen.findByLabelText("Step 1 of 2");
    fireEvent.change(screen.getByLabelText("Amount (NGN)"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Your saved details");

    fireEvent.click(screen.getByRole("button", { name: "Remove saved details" }));
    expect(await screen.findByLabelText("Step 2 of 4")).toBeInTheDocument();
    const deleteCall = apiFetch.mock.calls.find(
      ([path, init]) =>
        path === PROFILE_PATH && (init as RequestInit | undefined)?.method === "DELETE"
    );
    expect(deleteCall).toBeDefined();
    expect(screen.queryByText("Your saved details")).not.toBeInTheDocument();
  });

  it("falls back to manual details when the server says the saved profile is missing", async () => {
    auth.userId = USER_ID;
    savedProfileFixture = savedProfile;
    renderWith(<PaycrestDepositScreen onBack={vi.fn()} />);
    await screen.findByLabelText("Step 1 of 2");
    fireEvent.change(screen.getByLabelText("Amount (NGN)"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Your saved details");

    apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/paycrest/orders/onramp") {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: "SAVED_PROFILE_REQUIRED",
              message: "Enter your deposit details to continue.",
            },
          }),
          { status: 409 }
        );
      }
      return routes(path, init);
    });
    fireEvent.click(screen.getByRole("button", { name: "Get payment details" }));
    expect(await screen.findByLabelText("Step 2 of 4")).toBeInTheDocument();
  });

  it("keeps the manual form when the profile service is not configured", async () => {
    auth.userId = USER_ID;
    savedProfileErrorStatus = 503;
    renderWith(<PaycrestDepositScreen onBack={vi.fn()} />);
    expect(await screen.findByLabelText("Step 1 of 4")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Amount (NGN)"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByLabelText("Step 2 of 4")).toBeInTheDocument();
  });
});
