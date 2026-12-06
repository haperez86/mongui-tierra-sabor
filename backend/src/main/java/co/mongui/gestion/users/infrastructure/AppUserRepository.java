package co.mongui.gestion.users.infrastructure;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.domain.Role;
import jakarta.persistence.LockModeType;

public interface AppUserRepository extends JpaRepository<AppUser, Long> {

    Optional<AppUser> findByUsername(String username);

    boolean existsByUsername(String username);

    List<AppUser> findByRoleAndActiveTrueOrderByFullNameAscIdAsc(Role role);

    List<AppUser> findByRoleInAndActiveTrueOrderByFullNameAscIdAsc(java.util.Collection<Role> roles);

    /** Administradores activos bloqueados (FOR UPDATE): serializa desactivaciones simultáneas. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from AppUser u where u.role = co.mongui.gestion.users.domain.Role.ADMIN and u.active = true order by u.id")
    List<AppUser> lockActiveAdmins();
}
