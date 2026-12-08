import { Navigate, Outlet } from "react-router-dom";
import { useSelector } from "react-redux";

const PublicRoutes = () => {
    const { user } = useSelector((state) => state.user);

    if (user) {
        // If logged in, redirect based on their authority
        
        return <Navigate to="/admin/dashboard" replace />;
    }

    // If NOT logged in, show the login/register page they asked for
    return <Outlet />;
};

export default PublicRoutes;