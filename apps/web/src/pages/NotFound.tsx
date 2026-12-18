import { Link } from "@tanstack/react-router";
import { Compass } from "lucide-react";
import { Button, Card, EmptyState } from "@firmos/ui";
import { Page } from "../app/PageHeader";

export function NotFoundPage() {
  return (
    <Page>
      <Card>
        <EmptyState icon={<Compass className="size-5" />} title="This page doesn't exist" body="The link may be old, or the record may have moved. Use search (Ctrl K) to find what you need."
          action={<Link to="/"><Button variant="primary">Go to Home</Button></Link>} />
      </Card>
    </Page>
  );
}
