import { useNavigate, useSearchParams } from "react-router-dom";
import { sessionReturnTarget, useSession } from "../api/session.js";
import { ChangePasswordForm } from "../components/ChangePasswordForm.js";

export default function ChangePasswordPage() {
  const { changePassword } = useSession();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  return (
    <ChangePasswordForm
      onChangePassword={async ({ newPassword }) => {
        if (await changePassword(newPassword)) {
          navigate(sessionReturnTarget(search.get("next")), { replace: true });
        }
      }}
    />
  );
}
