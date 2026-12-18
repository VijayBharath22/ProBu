import { Skeleton } from "@/components/ui/skeleton";
import { Paper } from "@/components/ui/paper";
import {
  VaultEnvironmentTag,
  VaultMask,
  VaultNotice,
} from "./vault-components";
import "./vault.css";

export function VaultGallery() {
  return (
    <section id="vault" className="gallery-grid" aria-label="Vault">
      <Paper tilt={false} className="gallery-sheet">
        <h3 className="gallery-label">Vault</h3>
        <VaultNotice />
        <div className="vault-gallery-samples">
          <VaultEnvironmentTag
            environment={{
              id: "development",
              name: "Development",
              tone: "blue",
            }}
          />
          <VaultEnvironmentTag
            environment={{ id: "staging", name: "Staging", tone: "yellow" }}
          />
          <VaultEnvironmentTag
            environment={{
              id: "production",
              name: "Production",
              tone: "peach",
            }}
          />
          <VaultMask />
        </div>
      </Paper>
      <Paper tilt={false} className="gallery-sheet">
        <h3 className="gallery-label">Vault states</h3>
        <div className="vault-gallery-states">
          <div>
            <p>Opening Vault…</p>
            <Skeleton className="h-5 w-full" />
          </div>
          <div>
            <strong>No matching variables</strong>
            <p>Clear the search to see variables in this environment.</p>
          </div>
          <div>
            <strong>Vault unavailable</strong>
            <p>
              The Vault encryption key is unavailable. Contact your instance
              operator.
            </p>
          </div>
          <div>
            <strong>Vault could not load</strong>
            <p>Refresh the page to try again.</p>
          </div>
        </div>
      </Paper>
    </section>
  );
}
