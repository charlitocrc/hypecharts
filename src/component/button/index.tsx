import { ParentComponent, ParentProps, JSX } from 'solid-js'

export type ButtonType = 'confirm' | 'cancel' | 'ghost' | 'danger'
export interface ButtonProps extends ParentProps {
  class?: string
  style?: JSX.CSSProperties | string
  type?: ButtonType
  htmlType?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  align?: 'left' | 'right'
  onClick?: () => void
}

const Button: ParentComponent<ButtonProps> = props => (
  <button
    type={props.htmlType ?? 'button'}
    disabled={props.disabled}
    style={props.style}
    class={`klinecharts-pro-button ${props.type ?? 'confirm'}${props.align === 'left' ? ' is-left' : ''} ${props.class ?? ''}`}
    onClick={props.onClick}
  >
    {props.children}
  </button>
)

export default Button
