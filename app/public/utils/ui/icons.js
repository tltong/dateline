const names=new Set(['heart','pin','calendar','coin','person','search','people']);
export function icon(name){return names.has(name)?'<svg class="ui-icon" aria-hidden="true" focusable="false"><use href="/assets/icons/ui.svg#'+name+'"></use></svg>':'';}
