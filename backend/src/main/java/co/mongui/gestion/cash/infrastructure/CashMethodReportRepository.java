package co.mongui.gestion.cash.infrastructure;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import co.mongui.gestion.cash.domain.CashMethodReport;

public interface CashMethodReportRepository extends JpaRepository<CashMethodReport, Long> {

    List<CashMethodReport> findByCashSessionId(Long cashSessionId);
}
