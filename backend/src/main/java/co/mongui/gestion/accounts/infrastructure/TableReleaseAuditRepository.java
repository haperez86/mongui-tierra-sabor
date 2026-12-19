package co.mongui.gestion.accounts.infrastructure;

import org.springframework.data.jpa.repository.JpaRepository;

import co.mongui.gestion.accounts.domain.TableReleaseAudit;

public interface TableReleaseAuditRepository extends JpaRepository<TableReleaseAudit, Long> {
}
