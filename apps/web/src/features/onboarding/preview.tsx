import { Link } from "react-router";
import { Archive, ProjectForm } from "./controls";
import { OnboardingLayout } from "./onboarding";

const projectPreview = () => "Preview only. No project was created or joined.";

function archivePreview(files: FileList | null) {
  return files?.length === 1 && /\.probu$/i.test(files[0]!.name)
    ? "Preview only. File selected but not opened."
    : "Choose one .probu archive.";
}

export function OnboardingPreview() {
  return (
    <OnboardingLayout
      name="Maya"
      account={
        <span>
          Preview · Maya (fictional){" "}
          <Link to="../sign-in">Not you? Sign out</Link>
        </span>
      }
      create={<ProjectForm onPreview={projectPreview} />}
      join={<ProjectForm join onPreview={projectPreview} />}
      archive={<Archive onSelect={archivePreview} />}
    />
  );
}
