/** @aiPurpose Keep operation hints beside domain-owned oRPC procedures without introducing a second registry. */
/** @aiPurpose Supply shared host hints. @aiUsage Use oc.$meta<ServiceMeta>({}); providers enforce admission and domain rules. */
export type ServiceMeta = {
  title?: string;
  description?: string;
  effect?: 'read' | 'write';
  permissions?: readonly string[];
  idempotent?: boolean;
  destructive?: boolean;
  /** Observable effects and completion meaning for local browser/agent consumers. */
  effects?: readonly ('observe' | 'presentation' | 'draft' | 'preview' | 'persist' | 'submit')[];
  completion?: string;
  preconditions?: readonly string[];
  examples?: readonly {description: string; input: unknown}[];
  limits?: Readonly<Record<string, number | string>>;
  /** Input field holding the caller's request identity, when required. */
  requestIdentity?: string;
  cli?: false | {
    command?: readonly string[];
    description?: string;
    /** Existing object field, including a union whose every branch is an object, that receives flat CLI JSON keys absent from the outer schema. */
    inputField?: string;
    arguments?: readonly {
      /** Dot-separated property path, e.g. params.componentId. */
      field: string;
      name?: string;
      positional?: boolean;
      description?: string;
    }[];
  };
  /** Constraints that JSON Schema cannot fully express, e.g. custom refinements. */
  projectionNotes?: readonly {
    direction: 'input' | 'output';
    path: string;
    message: string;
  }[];
};
