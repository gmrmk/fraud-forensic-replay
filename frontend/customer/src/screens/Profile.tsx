import { useData } from "../store/data";
import { categoryLabel, maskBrand } from "../lib/derive";
import { Facts } from "../components/Facts";
import { Once } from "../components/Once";

export function Profile() {
  const { account } = useData();
  if (!account) return null;

  return (
    <div className="grid gap-4">
      <div className="px-0.5">
        <h2 className="font-sans text-ink font-bold" style={{ fontSize: 18 }}>{account.customer.name}</h2>
        <div className="text-muted-strong mt-0.5" style={{ fontSize: 12 }}>Signature cardholder since 2019</div>
      </div>

      <dl className="bg-panel rounded-[14px] px-4 py-1 divide-y divide-line">
        {[
          ["Email", "marcus.chen@tealmoor.example"],
          ["Phone", "+1 (713) 555-0142"],
          ["Address", "Memorial Dr, Houston, TX 77007"],
        ].map(([name, value]) => (
          <div key={name} className="py-2">
            <dt className="text-muted-strong" style={{ fontSize: 10 }}>{name}</dt>
            <dd className="text-ink break-words mt-0.5" style={{ fontSize: 13 }}>{value}</dd>
          </div>
        ))}
      </dl>
      <Facts
        title="Account details"
        rows={[
          ["Account type", categoryLabel(account.account.type)],
          ["Account number", `····${account.account.account_number_last4}`],
          ["Card network", maskBrand(account.card.network).toUpperCase()],
          ["Credit limit", `$${account.credit_limit.toLocaleString("en-US")}`],
        ]}
      />
      <Facts
        title="Security"
        rows={[
          ["Two-factor authentication", <span style={{ fontSize: 11.5 }}>Texts to ···0142</span>],
          [
            "Password",
            <span className="flex flex-wrap items-center justify-end gap-x-2">
              <span style={{ fontSize: 11.5 }}>Changed 3 months ago</span>
              <Once label="Change password" done="Reset link sent" className="px-2" idle="text-indigo" />
            </span>,
          ],
        ]}
      />
    </div>
  );
}
