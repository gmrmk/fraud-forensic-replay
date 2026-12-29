import { type ComponentProps, type ReactElement } from "react";
import { LayerPanels } from "./LayerPanels";
import { DrawStrip } from "./paths/DrawStrip";
import { TopMenu } from "./TopMenu";

/** Where the focus goes when a draft ends: New path at the head of the left list, else the button that folds the
 *  list, since New path is drawn only while the list is open on its paths. */
function focusAfterDraft(): void {
  (document.querySelector<HTMLElement>("[data-new-path]") ?? document.querySelector<HTMLElement>("aside[data-list] button[aria-expanded]"))?.focus();
}

/**
 * The map menu the top bar mounts in a case: a Layers button with the layer rows. Its scroller shows the foot
 * shade while more lies below.
 *
 * The drawing strip of the investigator's own paths is mounted after the menu, outside it. It draws nothing
 * without a draft.
 */
export function MapMenus(props: ComponentProps<typeof LayerPanels>): ReactElement {
  return (
    <>
      <TopMenu label="Layers" footCue>
        <LayerPanels {...props} />
      </TopMenu>
      <DrawStrip returnFocus={focusAfterDraft} />
    </>
  );
}
