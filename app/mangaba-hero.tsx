import { ArrowUpRight, Search, UserRound } from "lucide-react";
import { useSyncExternalStore, type MouseEvent } from "react";
import type { Member } from "./member-types";
import { Avatar, AvatarSkeleton, identityStyle } from "./identity-art";
import { ActionLink } from "./site-actions";
import { HeroBackground } from "./visual-effects";
import { useReducedMotion } from "./community-motion";
import GridMotion from "./bits/GridMotion";
import "./mangaba-hero.css";

type Props = {
  members: Member[];
  loading: boolean;
  profileLink: (event: MouseEvent<HTMLAnchorElement>) => void;
};

const narrowScreen = "(max-width: 760px)";
function observeScreen(update: () => void) {
  const media = matchMedia(narrowScreen);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

export default function MangabaHero({ members, loading, profileLink }: Props) {
  const compact = useSyncExternalStore(observeScreen, () => matchMedia(narrowScreen).matches, () => false);
  const reduced = useReducedMotion();
  const columns = compact ? 3 : 4;
  const rows = compact ? 2 : 3;

  function renderMember(member: Member, copy: boolean, position: number) {
    const id = "mural-profile-" + member.id;
    return <a key={member.id} className="people-mural-person" id={copy ? undefined : id} href={"#perfil/" + member.id}
      tabIndex={copy ? -1 : undefined} aria-label={"Ver perfil de " + member.name} title={member.name} draggable={false}
      onClick={event => {
        if (!copy) return profileLink(event);
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        const original = document.getElementById(id);
        const row = original?.closest(".grid-motion__row");
        if (!original || !row) return;
        row.scrollLeft += original.getBoundingClientRect().left - row.getBoundingClientRect().left - 12;
        original.click();
      }}>
      <div className="people-mural-portrait" style={identityStyle(member.id)}>
        <Avatar member={member} loading={position < columns ? "eager" : "lazy"} />
      </div>
      <span className="people-mural-caption"><span className="people-mural-name">{member.name}</span><ArrowUpRight size={12} aria-hidden="true" /></span>
    </a>;
  }

  return <section className="people-hero" aria-labelledby="hero-title">
    <HeroBackground kind="people" />
    <div className="shell people-hero-inner">
      <div className="people-hero-copy">
        <h1 id="hero-title">Pessoas da rede</h1>
        <p>Encontre quem compartilha seus interesses ou pode colaborar com você.</p>
        <div className="people-hero-actions">
          <ActionLink href="#diretorio"><Search size={17} aria-hidden="true" />Buscar pessoas</ActionLink>
          <ActionLink variant="secondary" href="#meu-perfil" onClick={profileLink}><UserRound size={17} aria-hidden="true" />Meu perfil</ActionLink>
        </div>
      </div>
      <section className="people-mural" aria-label="Mural de pessoas da rede" aria-busy={loading || undefined}>
        {loading ? <div className="people-mural-loading" aria-hidden="true">
          <GridMotion items={Array.from({ length: 12 }, (_, index) => index)} columns={4} rows={3} stopped
            renderTile={() => <div className="people-mural-person people-mural-skeleton">
              <AvatarSkeleton /><span className="people-mural-caption" />
            </div>} />
        </div> : !!members.length && <GridMotion items={members} columns={columns} rows={Math.min(rows, Math.ceil(members.length / columns))}
          stopped={reduced} renderTile={renderMember} />}
      </section>
    </div>
  </section>;
}
