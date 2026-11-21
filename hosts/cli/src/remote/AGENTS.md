# Contract command implementation

Read [CLI application](../../AGENTS.md) and [remote usage](../../docs/remote/README.md). This is the unified CLI host's internal contract/watch/receiver implementation, not an independent package. Derive public commands from canonical contract metadata, use public SDK connections and preserve explicit credentials, exact Origin, original unknown outcomes and awaited client close. Never retry mutations or open private storage behind public contracts. Receiver domain behavior remains in its owned module.
