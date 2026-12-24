import React from 'react';
import { Select, type SelectOption } from '@aiostreams/ui/select';

/** The same control as connected Settings. The hidden native field keeps
 * the option text indexed by the drawer's search, without an OS popup. */
export function PlayerSettingChoice({ name, label, value, onValueChange, disabled, children }: {
  name: string;
  label?: string;
  value: string;
  onValueChange(value: string): void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const options: SelectOption[] = [];
  function collect(nodes: React.ReactNode, group?: string) {
    React.Children.forEach(nodes, node => {
      if (!React.isValidElement<React.OptionHTMLAttributes<HTMLOptionElement> & {label?: string}>(node)) return;
      if (node.type === 'option' && typeof node.props.children === 'string') {
        options.push({ value: String(node.props.value), label: node.props.children, disabled: node.props.disabled, group });
      } else if (node.type === 'optgroup' || node.type === React.Fragment) {
        collect(node.props.children, node.props.label ?? group);
      }
    });
  }
  collect(children);
  return <Select aria-label={name} label={label} disabled={disabled} value={value}
    options={options} onValueChange={onValueChange} menuPosition="popper" nativeMenuScroll
    fieldClass={label?'tsugi-player-choice-labeled':undefined}
    data-ui="player-settings-choice" data-value={value} className="tsugi-player-choice-trigger"
    contentClass="tsugi-player-choice-popup" viewportClass="tsugi-player-choice-viewport" itemClass="tsugi-player-choice-item" />;
}
