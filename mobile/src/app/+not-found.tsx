import { Redirect } from "expo-router";

/** Unknown deep links (reservajato://...) land on Buscar. */
export default function NotFoundScreen() {
  return <Redirect href="/" />;
}
