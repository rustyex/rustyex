// A counter that the registry bumps when a definition changes. Reads of railViews and roomTabs track it.
export const registryRev = $state({ n: 0 });
