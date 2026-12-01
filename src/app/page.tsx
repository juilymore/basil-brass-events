import EventsList from "@/components/EventsList";
import Hero from "@/components/Hero";
import { Page } from "@/components/ui";

export default function Home() {
  return (
    <>
      <Hero />
      <Page>
        <EventsList />
      </Page>
    </>
  );
}
